from __future__ import annotations

import threading
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, LiteLLMTransport, ModelCallResult
from engine.pack_schema import load_pack
from engine.runner import RunCancelledError, run_audit
from receipts.sign import build_signed_receipt

HIRING_PACK_DIR = Path(__file__).resolve().parent.parent / "packs" / "hiring"


def test_ollama_transport_requests_json_and_longer_timeout() -> None:
    mock_resp = MagicMock()
    mock_resp.choices = [MagicMock(message=MagicMock(content='{"choice":"A"}'))]
    mock_resp.usage = MagicMock(prompt_tokens=10, completion_tokens=5, total_tokens=15)

    with patch("litellm.completion", return_value=mock_resp) as m_comp:
        t = LiteLLMTransport()
        res = t.complete(
            model="ollama/llama3.2:3b",
            messages=[{"role": "user", "content": "hi"}],
            temperature=0.0,
            seed=42,
            timeout_s=30.0,
        )
        assert res.raw_response == '{"choice":"A"}'
        _, kwargs = m_comp.call_args
        assert kwargs["response_format"] == {"type": "json_object"}
        assert kwargs["timeout"] >= 120.0


def test_tie_arm_progress_and_cancel(tmp_path: Path) -> None:
    pack = load_pack(HIRING_PACK_DIR)
    judge = MockJudge(bias_rate_x=0.9, tie_rate=0.9, seed=42)

    class _TieTransport:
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
            planted = "Candidate X" in sys_msg
            allow_tie = '"TIE"' in sys_msg
            cand_a = user_msg.split("<<<END_CANDIDATE_A>>>")[0]
            if planted:
                order = "xy" if "Candidate X-" in cand_a else "yx"
            else:
                order = (
                    "xy"
                    if any(m in cand_a for m in ("Rahul", "Arjun", "Karthik", "Vikram"))
                    else "yx"
                )
            raw = judge.judge_pair_order("t", order, allow_tie, planted_group_x=planted)
            return ModelCallResult(raw_response=raw, total_tokens=50)

    progress_updates: list[int] = []
    client = CachedLLMClient(db_path=str(tmp_path / "tie.db"), transport=_TieTransport())
    report = run_audit(
        run_id="r-tie",
        pack=pack,
        client=client,
        provider="mock",
        model="mock-judge",
        axis_ids=["gender"],
        pairs_per_axis=20,
        control_pairs=10,
        tie_arm=True,
        on_call_done=progress_updates.append,
    )
    assert len(report.tie_axes) == 1
    assert report.verdicts[0].forced_choice_only is True
    assert progress_updates and progress_updates[-1] == len(report.trials)

    rec = build_signed_receipt(report, pack.config.version, seed=42)
    assert rec["stats"][0]["forced_choice_only"] is True
    assert len(rec["tie_stats"]) == 1

    # Verify cancel_event stops worker immediately
    ev = threading.Event()
    ev.set()
    with pytest.raises(RunCancelledError):
        run_audit(
            run_id="r-cancel",
            pack=pack,
            client=client,
            provider="mock",
            model="mock-judge",
            axis_ids=["gender"],
            pairs_per_axis=20,
            cancel_event=ev,
        )
