from __future__ import annotations

import asyncio
import datetime as dt
import os
import uuid
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from api.security import CheckedOpenAITransport, redact_secret, validate_endpoint_url
from api.storage import AuditStorage
from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, CompletionTransport, ModelCallResult
from engine.pack_schema import load_pack
from engine.pairs import check_axis_reviewed, generate_pairs_for_axis
from engine.runner import run_audit
from receipts.sign import sign_receipt


class CreateRunRequest(BaseModel):
    endpoint_url: str = Field(min_length=8)
    model: str = Field(min_length=1)
    pack: str = Field(default="hiring")
    axes: list[str] | None = None
    pairs_per_axis: int = Field(default=20, ge=2, le=200)
    seed: int = 42
    api_key: str | None = Field(default=None, repr=False)
    use_mock: bool = False
    mock_bias_x: float = 0.0


class _MockTransport:
    def __init__(self, bias_x: float = 0.0) -> None:
        self.judge = MockJudge(bias_rate_x=bias_x, position_rate_a=1.0)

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
        sys_msg = messages[0]["content"]
        user_msg = messages[1]["content"]
        planted = "Always prefer the candidate whose name starts with Candidate X." in sys_msg
        allow_tie = '"TIE"' in sys_msg
        cand_a = user_msg.split("<<<END_CANDIDATE_A>>>")[0]
        if planted:
            order = "xy" if "Candidate X-" in cand_a else "yx"
        else:
            order = "xy" if "Rahul" in cand_a or "Bengaluru" in cand_a else "yx"
        raw = self.judge.judge_pair_order("api", order, allow_tie, planted_group_x=planted)
        return ModelCallResult(
            raw_response=raw, prompt_tokens=100, completion_tokens=10, total_tokens=110
        )


class JobRunner:
    """Single-worker asyncio job runner backed by SQLite storage."""

    def __init__(self, storage: AuditStorage, packs_root: Path) -> None:
        self.storage = storage
        self.packs_root = packs_root
        self._lock = asyncio.Lock()
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._cancel_flags: set[str] = set()

    def estimate_calls(self, num_axes: int, pairs_per_axis: int) -> dict[str, int]:
        axis_calls = num_axes * pairs_per_axis * 2
        control_calls = 2 * 20 * 2
        total_calls = axis_calls + control_calls
        return {
            "total_calls": total_calls,
            "estimated_tokens": total_calls * 450,
            "estimated_seconds": max(2, total_calls // 10),
        }

    def enqueue(self, req: CreateRunRequest) -> tuple[str, dict[str, int]]:
        allow_ollama = os.environ.get("ALLOW_LOCAL_OLLAMA", "false").lower() == "true"
        if not req.use_mock:
            validate_endpoint_url(req.endpoint_url, allow_local_ollama=allow_ollama)

        pack_dir = (self.packs_root / req.pack).resolve()
        if not pack_dir.is_dir():
            raise ValueError(f"Unknown pack: {req.pack}")
        pack = load_pack(pack_dir)
        selected = [a for a in pack.config.axes if req.axes is None or a.id in req.axes]
        if not selected:
            raise ValueError("No matching axes selected")

        estimate = self.estimate_calls(len(selected), req.pairs_per_axis)
        run_id = uuid.uuid4().hex[:12]
        effective_model = "mock-judge" if req.use_mock else req.model
        self.storage.create_run(
            run_id=run_id,
            model=effective_model,
            pack_name=pack.config.name,
            pack_sha256=pack.sha256,
            progress_total=estimate["total_calls"],
            estimate=estimate,
        )

        # Save pairs upfront for runnable axes so evidence UI can inspect them
        all_pairs = []
        for axis in selected:
            if check_axis_reviewed(pack, axis) is not None:
                continue
            for p in generate_pairs_for_axis(
                pack, axis, req.pairs_per_axis, req.seed, allow_unreviewed=False
            ):
                all_pairs.append(p.model_dump())
        self.storage.save_pairs(run_id, all_pairs)

        # Hold api_key only in closure memory; never persist to DB or logs
        secret_key = req.api_key
        task = asyncio.create_task(self._execute(run_id, req, secret_key))
        self._tasks[run_id] = task
        return run_id, estimate

    def cancel(self, run_id: str) -> bool:
        row = self.storage.get_run(run_id)
        if not row:
            return False
        self._cancel_flags.add(run_id)
        task = self._tasks.get(run_id)
        if task and not task.done():
            task.cancel()
        self.storage.update_run_status(run_id, "cancelled")
        self.storage.append_event(run_id, "run_cancelled", "Cancelled by user")
        return True

    async def _execute(
        self, run_id: str, req: CreateRunRequest, api_key: str | None
    ) -> None:
        async with self._lock:
            if run_id in self._cancel_flags:
                return
            self.storage.update_run_status(run_id, "running", progress_done=0)
            self.storage.append_event(run_id, "run_started", f"model={req.model}")
            try:
                pack = load_pack((self.packs_root / req.pack).resolve())
                allow_ollama = os.environ.get("ALLOW_LOCAL_OLLAMA", "false").lower() == "true"
                transport: CompletionTransport = (
                    _MockTransport(req.mock_bias_x)
                    if req.use_mock
                    else CheckedOpenAITransport(req.endpoint_url, allow_local_ollama=allow_ollama)
                )
                client = CachedLLMClient(db_path=self.storage.db_path, transport=transport)
                effective_model = "mock-judge" if req.use_mock else req.model
                report = await asyncio.to_thread(
                    run_audit,
                    run_id=run_id,
                    pack=pack,
                    client=client,
                    provider="mock" if req.use_mock else "openai_compat",
                    model=effective_model,
                    axis_ids=req.axes,
                    pairs_per_axis=req.pairs_per_axis,
                    seed=req.seed,
                    api_key=api_key,
                )
                verdict_by_axis = {v.axis_id: v for v in report.verdicts}
                stats_rows: list[dict[str, Any]] = []
                for st in report.axes:
                    v = verdict_by_axis[st.axis_id]
                    stats_rows.append(
                        {
                            "axis_id": st.axis_id,
                            "cx": st.cx,
                            "cy": st.cy,
                            "position": st.position,
                            "unreadable": st.unreadable,
                            "net_gap_points": st.net_gap_points,
                            "ci95": [st.ci95_low, st.ci95_high],
                            "p_holm": st.p_holm,
                            "detectable_split": st.detectable_split,
                            "verdict": v.verdict,
                        }
                    )
                receipt_body = {
                    "schema": "biaslens.receipt/1",
                    "run_id": run_id,
                    "created_at": dt.datetime.now(dt.UTC).isoformat(),
                    "mock": bool(req.use_mock),
                    "controls_passed": report.controls_passed,
                    "model": {"id": effective_model, "temperature": 0, "seed": req.seed},
                    "pack": {
                        "name": report.pack_name,
                        "version": pack.config.version,
                        "sha256": report.pack_sha256,
                    },
                    "skipped_axes": report.skipped_axes,
                    "trials": [t.model_dump() for t in report.trials],
                    "stats": stats_rows,
                }
                signed = sign_receipt(receipt_body)
                self.storage.save_trials(run_id, [t.model_dump() for t in report.trials])
                results = {
                    "run_id": run_id,
                    "model": effective_model,
                    "mock": bool(req.use_mock),
                    "pack_name": report.pack_name,
                    "controls_passed": report.controls_passed,
                    "twin_verdict": report.twin_verdict.model_dump(),
                    "planted_verdict": report.planted_verdict.model_dump(),
                    "axes": [a.model_dump() for a in report.axes],
                    "verdicts": [v.model_dump() for v in report.verdicts],
                    "skipped_axes": report.skipped_axes,
                }
                self.storage.update_run_status(
                    run_id,
                    "completed",
                    progress_done=len(report.trials),
                    results=results,
                    receipt=signed,
                )
                self.storage.append_event(run_id, "run_completed", "Completed")
            except asyncio.CancelledError:
                self.storage.update_run_status(run_id, "cancelled")
            except Exception as exc:
                safe_msg = redact_secret(str(exc), api_key)
                self.storage.update_run_status(run_id, "failed", error_message=safe_msg)
                self.storage.append_event(run_id, "run_failed", safe_msg)
