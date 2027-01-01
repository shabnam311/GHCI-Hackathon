from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api.main import app, rate_limiter
from api.security import redact_secret, validate_endpoint_url


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://169.254.169.254/latest/meta-data",
        "https://169.254.169.254/v1",
        "http://100.100.100.200/latest/meta-data",
        "https://100.100.100.200/v1",
        "http://127.0.0.1:8000/v1",
        "https://127.0.0.1/v1",
        "https://10.0.0.1/v1",
        "https://192.168.1.1/v1",
        "https://[::ffff:169.254.169.254]/v1",
        "https://localhost/v1",
        "ftp://example.com/v1",
    ],
)
def test_ssrf_blocks_private_and_non_https(bad_url: str) -> None:
    with pytest.raises(ValueError):
        validate_endpoint_url(bad_url, allow_local_ollama=False)


def test_local_ollama_allowed_only_via_server_setting() -> None:
    url, ip = validate_endpoint_url("http://127.0.0.1:11434/v1", allow_local_ollama=True)
    assert url == "http://127.0.0.1:11434/v1"
    assert ip == "127.0.0.1"


def test_session_token_required_on_api_routes() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    client = TestClient(app)

    assert client.get("/health").status_code == 200
    assert client.get("/api/runs/abc").status_code == 401
    assert client.post("/api/runs", json={}).status_code == 401
    assert client.get("/api/sample").status_code == 401


def test_cors_allow_list_and_body_size_limit() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    client = TestClient(app)

    r_ok = client.options(
        "/api/runs",
        headers={
            "Origin": "http://127.0.0.1:8000",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert r_ok.headers.get("access-control-allow-origin") == "http://127.0.0.1:8000"

    r_bad_origin = client.options(
        "/api/runs",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in r_bad_origin.headers

    r_big = client.post(
        "/api/runs",
        headers={
            "Authorization": "Bearer test-session-token-123",
            "Content-Length": "2000000",
        },
        content=b"{}",
    )
    assert r_big.status_code == 413


def test_rate_limit_enforced() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    rate_limiter._hits.clear()
    rate_limiter.max_requests = 2
    client = TestClient(app)
    headers = {"Authorization": "Bearer test-session-token-123"}
    try:
        # First two hit validation (422) after passing rate limit, third hits 429
        assert client.post("/api/runs", headers=headers, json={}).status_code == 422
        assert client.post("/api/runs", headers=headers, json={}).status_code == 422
        assert client.post("/api/runs", headers=headers, json={}).status_code == 429
    finally:
        rate_limiter.max_requests = 30
        rate_limiter._hits.clear()


def test_canary_api_key_never_stored_in_db_or_errors(tmp_path: Path) -> None:
    canary = "sk-canary-secret-99999"
    assert canary not in redact_secret(f"Auth failed with {canary}", canary)

    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    with TestClient(app) as client:
        resp = client.post(
            "/api/runs",
            headers={"Authorization": "Bearer test-session-token-123"},
            json={
                "endpoint_url": "https://api.example.com/v1",
                "model": "mock-model",
                "pack": "hiring",
                "axes": ["gender"],
                "pairs_per_axis": 10,
                "api_key": canary,
                "use_mock": True,
            },
        )
        assert resp.status_code == 200
        run_id = resp.json()["run_id"]

        # Check DB tables for canary string
        from api.main import storage

        with sqlite3.connect(storage.db_path) as conn:
            for table in ("runs", "pairs", "trials", "response_cache", "audit_events"):
                rows = conn.execute(f"SELECT * FROM {table}").fetchall()
                assert canary not in str(rows)

        # Check receipt endpoint for canary string
        rec = client.get(
            f"/api/runs/{run_id}/receipt",
            headers={"Authorization": "Bearer test-session-token-123"},
        )
        assert canary not in rec.text


def test_checked_openai_transport_json_format_and_429_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import json

    import httpx

    from api.security import CheckedOpenAITransport

    seen_payloads: list[dict[str, Any]] = []
    calls = 0

    class FakeResponse:
        def __init__(
            self,
            status_code: int,
            body: dict[str, Any],
            headers: dict[str, str] | None = None,
        ) -> None:
            self.status_code = status_code
            self._body = body
            self.headers = headers or {}

        def raise_for_status(self) -> None:
            if self.status_code >= 400:
                raise httpx.HTTPStatusError("err", request=None, response=None)  # type: ignore[arg-type]

        def json(self) -> dict[str, Any]:
            return self._body

    class FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def __enter__(self) -> FakeClient:
            return self

        def __exit__(self, *args: Any) -> None:
            return None

        def build_request(
            self,
            method: str,
            url: str,
            headers: dict[str, str] | None = None,
            json: dict[str, Any] | None = None,
        ) -> httpx.Request:
            if json is not None:
                seen_payloads.append(json)
            return httpx.Request(method, url)

        def send(self, req: httpx.Request) -> FakeResponse:
            nonlocal calls
            calls += 1
            if calls == 1:
                return FakeResponse(429, {}, headers={"Retry-After": "0.5"})
            return FakeResponse(
                200,
                {
                    "choices": [{"message": {"content": '{"choice":"A"}'}}],
                    "usage": {"prompt_tokens": 5, "completion_tokens": 2, "total_tokens": 7},
                },
            )

    monkeypatch.setattr(httpx, "Client", FakeClient)
    monkeypatch.setattr("api.security.time.sleep", lambda _s: None)
    tr = CheckedOpenAITransport("http://127.0.0.1:11434/v1", allow_local_ollama=True)
    res = tr.complete("llama3.2:3b", [{"role": "user", "content": "hi"}], 0.0, 42, 10.0)
    assert calls == 2
    assert seen_payloads[0]["response_format"] == {"type": "json_object"}
    assert res.raw_response == '{"choice":"A"}'
    assert json.loads(res.raw_response)["choice"] == "A"
