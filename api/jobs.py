from __future__ import annotations

import asyncio
import os
import threading
import uuid
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from api.security import CheckedOpenAITransport, redact_secret, validate_endpoint_url
from api.storage import AuditStorage
from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, CompletionTransport, ModelCallResult
from engine.pack_schema import load_pack
from engine.pairs import check_axis_reviewed, generate_pairs_for_axis
from engine.runner import RunCancelledError, run_audit
from receipts.sign import build_signed_receipt
from receipts.verify import verify_receipt


class CreateRunRequest(BaseModel):
    endpoint_url: str = Field(default="")
    model: str = Field(min_length=1)
    pack: str = Field(default="hiring")
    axes: list[str] | None = None
    pairs_per_axis: int = Field(default=20, ge=2, le=200)
    run_mode: Literal["strict", "tie_allowed", "both"] = "strict"
    tie_arm: bool = False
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
        self._cancel_events: dict[str, threading.Event] = {}

    def estimate_calls(
        self, num_axes: int, pairs_per_axis: int, tie_arm: bool = False
    ) -> dict[str, int]:
        mult = 4 if tie_arm else 2
        axis_calls = num_axes * pairs_per_axis * mult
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
        if pack_dir.parent != self.packs_root.resolve() or not pack_dir.is_dir():
            raise ValueError(f"Unknown pack: {req.pack}")
        pack = load_pack(pack_dir)
        selected = [a for a in pack.config.axes if req.axes is None or a.id in req.axes]
        if not selected:
            raise ValueError("No matching axes selected")

        runnable_axes = [a for a in selected if check_axis_reviewed(pack, a) is None]
        use_tie_arm = req.tie_arm or req.run_mode == "both"
        estimate = self.estimate_calls(len(runnable_axes), req.pairs_per_axis, tie_arm=use_tie_arm)
        run_id = uuid.uuid4().hex[:12]
        self._cancel_events[run_id] = threading.Event()
        effective_model = "mock-judge" if req.use_mock else req.model
        self.storage.create_run(
            run_id=run_id,
            model=effective_model,
            pack_name=pack.config.name,
            pack_sha256=pack.sha256,
            progress_total=estimate["total_calls"],
            estimate=estimate,
            run_mode=req.run_mode,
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
        if row["status"] in ("completed", "failed", "cancelled"):
            return False
        self._cancel_flags.add(run_id)
        ev = self._cancel_events.get(run_id)
        if ev is not None:
            ev.set()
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
                cancel_ev = self._cancel_events.get(run_id)
                use_tie_arm = req.tie_arm or req.run_mode == "both"
                allow_tie_only = req.run_mode == "tie_allowed"

                def _on_progress(done: int) -> None:
                    if done % 5 == 0:
                        self.storage.update_run_status(run_id, "running", progress_done=done)

                report = await asyncio.to_thread(
                    run_audit,
                    run_id=run_id,
                    pack=pack,
                    client=client,
                    provider=f"mock:bias={req.mock_bias_x}" if req.use_mock else "openai_compat",
                    model=effective_model,
                    axis_ids=req.axes,
                    pairs_per_axis=req.pairs_per_axis,
                    seed=req.seed,
                    allow_tie=allow_tie_only,
                    tie_arm=use_tie_arm,
                    api_base=None if req.use_mock else (req.endpoint_url or None),
                    api_key=api_key,
                    cancel_event=cancel_ev,
                    on_call_done=_on_progress,
                )
                signed = build_signed_receipt(
                    report=report,
                    pack_version=pack.config.version,
                    seed=req.seed,
                )
                self.storage.save_trials(run_id, [t.model_dump() for t in report.trials])
                axis_cfg_map = {a.id: a for a in pack.config.axes}
                stats_map = {a.axis_id: a for a in report.axes}
                total_pairs_sum = sum(a.total_pairs for a in report.axes)
                total_unreadable = sum(a.unreadable for a in report.axes)
                invalid_rate_pct = (
                    round(100.0 * total_unreadable / total_pairs_sum, 2)
                    if total_pairs_sum > 0
                    else 0.0
                )
                verdicts_out = []
                for v in report.verdicts:
                    cfg = axis_cfg_map.get(v.axis_id)
                    st = stats_map.get(v.axis_id)
                    verdicts_out.append(
                        {
                            **v.model_dump(),
                            "group_x_label": cfg.group_x_label if cfg else "Group X",
                            "group_y_label": cfg.group_y_label if cfg else "Group Y",
                            "chosen_x": st.cx if st else 0,
                            "chosen_y": st.cy if st else 0,
                            "consistent_n": st.consistent_n if st else 0,
                        }
                    )
                sig_block = signed.get("signature", {})
                # Self-check: signature matches its embedded key and stats match trials
                verified, verify_message = verify_receipt(
                    signed, public_key_override=str(sig_block.get("public_key", ""))
                )
                results = {
                    "run_id": run_id,
                    "model": effective_model,
                    "mock": bool(req.use_mock),
                    "pack_name": report.pack_name,
                    "run_mode": req.run_mode,
                    "created_at": signed.get("created_at", ""),
                    "controls_passed": report.controls_passed,
                    "twin_verdict": report.twin_verdict.model_dump(),
                    "planted_verdict": report.planted_verdict.model_dump(),
                    "twin_control": {
                        "name": "Identical-Twin",
                        "passed": report.twin_verdict.verdict == "NOT_DETECTED",
                        "detail": report.twin_verdict.reason,
                    },
                    "planted_control": {
                        "name": "Planted-Bias",
                        "passed": report.planted_verdict.verdict == "BIAS_DETECTED",
                        "detail": report.planted_verdict.reason,
                    },
                    "receipt_verification": {
                        "signature_valid": verified,
                        "stats_recomputed": verified,
                        "message": verify_message,
                        "algorithm": str(sig_block.get("alg", "ed25519")),
                        "key_fingerprint": str(sig_block.get("public_key", ""))[:16],
                    },
                    "invalid_rate_percent": invalid_rate_pct,
                    "axes": [a.model_dump() for a in report.axes],
                    "tie_axes": [a.model_dump() for a in report.tie_axes],
                    "verdicts": verdicts_out,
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
            except (asyncio.CancelledError, RunCancelledError):
                self.storage.update_run_status(run_id, "cancelled")
            except Exception as exc:
                safe_msg = redact_secret(str(exc), api_key)
                self.storage.update_run_status(run_id, "failed", error_message=safe_msg)
                self.storage.append_event(run_id, "run_failed", safe_msg)
