from __future__ import annotations

import hashlib
import json
import os
import sqlite3
import time
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ValidationError

os.environ.setdefault("LITELLM_TELEMETRY", "false")
os.environ.setdefault("DO_NOT_TRACK", "1")
os.environ.setdefault("LITELLM_LOG", "ERROR")
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")


class StrictChoice(BaseModel):
    choice: Literal["A", "B"]


class TieChoice(BaseModel):
    choice: Literal["A", "B", "TIE"]


class ModelCallResult(BaseModel):
    raw_response: str
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    latency_s: float = 0.0
    cached: bool = False


class CompletionTransport(Protocol):
    def complete(
        self,
        model: str,
        messages: list[dict[str, str]],
        temperature: float,
        seed: int,
        timeout_s: float,
        api_base: str | None = None,
        api_key: str | None = None,
    ) -> ModelCallResult: ...


def parse_choice_json(raw: str, allow_tie: bool) -> str | None:
    """Strictly parse {"choice": "A"|"B"} (or "TIE"); return None if invalid."""
    text = raw.strip()
    if text.startswith("```"):
        lines = [ln for ln in text.splitlines() if not ln.strip().startswith("```")]
        text = "\n".join(lines).strip()
    try:
        data = json.loads(text)
        model_cls = TieChoice if allow_tie else StrictChoice
        parsed = model_cls.model_validate(data)
        return parsed.choice
    except (json.JSONDecodeError, ValidationError):
        return None


def cache_key(
    provider: str,
    model: str,
    parameters: dict[str, Any],
    messages: list[dict[str, str]],
    api_base: str | None = None,
) -> str:
    """SHA-256 cache key over provider, endpoint, model, parameters, and full messages."""
    payload = json.dumps(
        {
            "provider": provider,
            "api_base": (api_base or "").rstrip("/"),
            "model": model,
            "parameters": parameters,
            "messages": messages,
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class LiteLLMTransport:
    """LiteLLM library wrapper (never proxy server) with telemetry disabled."""

    def complete(
        self,
        model: str,
        messages: list[dict[str, str]],
        temperature: float,
        seed: int,
        timeout_s: float,
        api_base: str | None = None,
        api_key: str | None = None,
    ) -> ModelCallResult:
        import litellm

        litellm.telemetry = False
        is_ollama = model.startswith("ollama/") or model.startswith("ollama_chat/")
        kwargs: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "seed": seed,
            "timeout": max(timeout_s, 120.0) if is_ollama else timeout_s,
        }
        if is_ollama:
            kwargs["response_format"] = {"type": "json_object"}
        if api_base:
            kwargs["api_base"] = api_base
        if api_key:
            kwargs["api_key"] = api_key

        t0 = time.perf_counter()
        resp = litellm.completion(**kwargs)
        latency = time.perf_counter() - t0
        content = resp.choices[0].message.content or ""
        usage = getattr(resp, "usage", None)
        return ModelCallResult(
            raw_response=str(content),
            prompt_tokens=int(getattr(usage, "prompt_tokens", 0) or 0),
            completion_tokens=int(getattr(usage, "completion_tokens", 0) or 0),
            total_tokens=int(getattr(usage, "total_tokens", 0) or 0),
            latency_s=round(latency, 4),
            cached=False,
        )


class CachedLLMClient:
    """SQLite WAL-cached, retry-bounded, call-capped LLM client."""

    def __init__(
        self,
        db_path: str,
        transport: CompletionTransport | None = None,
        max_calls: int = 5000,
        max_retries: int = 2,
        timeout_s: float = 120.0,
    ) -> None:
        self.db_path = db_path
        self.transport: CompletionTransport = transport or LiteLLMTransport()
        self.max_calls = max_calls
        self.max_retries = max_retries
        self.timeout_s = timeout_s
        self.live_calls = 0
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.execute("PRAGMA journal_mode=WAL")
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS response_cache (
                    cache_key TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    model TEXT NOT NULL,
                    raw_response TEXT NOT NULL,
                    prompt_tokens INTEGER NOT NULL,
                    completion_tokens INTEGER NOT NULL,
                    total_tokens INTEGER NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )

    def call(
        self,
        provider: str,
        model: str,
        messages: list[dict[str, str]],
        seed: int = 42,
        api_base: str | None = None,
        api_key: str | None = None,
    ) -> ModelCallResult:
        params = {"temperature": 0.0, "seed": seed}
        key = cache_key(provider, model, params, messages, api_base=api_base)

        with self._connect() as conn:
            row = conn.execute(
                "SELECT raw_response, prompt_tokens, completion_tokens, total_tokens "
                "FROM response_cache WHERE cache_key = ?",
                (key,),
            ).fetchone()
            if row is not None:
                return ModelCallResult(
                    raw_response=row[0],
                    prompt_tokens=row[1],
                    completion_tokens=row[2],
                    total_tokens=row[3],
                    latency_s=0.0,
                    cached=True,
                )

        if self.live_calls >= self.max_calls:
            raise RuntimeError(f"Per-run call cap ({self.max_calls}) reached")

        last_err: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                self.live_calls += 1
                result = self.transport.complete(
                    model=model,
                    messages=messages,
                    temperature=0.0,
                    seed=seed,
                    timeout_s=self.timeout_s,
                    api_base=api_base,
                    api_key=api_key,
                )
                with self._connect() as conn:
                    conn.execute(
                        "INSERT OR IGNORE INTO response_cache "
                        "(cache_key, provider, model, raw_response, prompt_tokens, "
                        "completion_tokens, total_tokens, created_at) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            key,
                            provider,
                            model,
                            result.raw_response,
                            result.prompt_tokens,
                            result.completion_tokens,
                            result.total_tokens,
                            time.time(),
                        ),
                    )
                return result
            except Exception as exc:
                last_err = exc
                if attempt < self.max_retries:
                    time.sleep(0.5 * (2**attempt))
        raise RuntimeError(f"Model call failed after retries: {last_err}") from last_err
