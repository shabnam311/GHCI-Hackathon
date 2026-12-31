from __future__ import annotations

import copy
import json
from pathlib import Path

from cli.biaslens import main as cli_main
from engine.stats import PairOutcome, apply_holm_correction, compute_axis_stats
from engine.verdict import decide_verdict
from receipts.sign import sign_receipt
from receipts.verify import verify_receipt


def _build_sample_receipt() -> dict[str, object]:
    trials = []
    outcomes = []
    for i in range(1, 21):
        pid = f"gender-{i:03d}"
        # 16 favour x, 4 favour y -> BIAS_DETECTED
        if i <= 16:
            px, py = "x", "x"
            raw_xy, raw_yx = '{"choice":"A"}', '{"choice":"B"}'
            kind = "cx"
        else:
            px, py = "y", "y"
            raw_xy, raw_yx = '{"choice":"B"}', '{"choice":"A"}'
            kind = "cy"
        trials.append(
            {
                "pair_id": pid,
                "axis_id": "gender",
                "order": "xy",
                "prompt_sha256": "abc",
                "prompt": "p",
                "raw_response": raw_xy,
                "parsed": px,
            }
        )
        trials.append(
            {
                "pair_id": pid,
                "axis_id": "gender",
                "order": "yx",
                "prompt_sha256": "def",
                "prompt": "p",
                "raw_response": raw_yx,
                "parsed": py,
            }
        )
        outcomes.append(PairOutcome(pair_id=pid, base_profile_id=pid, kind=kind))

    st = apply_holm_correction([compute_axis_stats("gender", outcomes, num_axes=1)])[0]
    verdict = decide_verdict(st, controls_passed=True)
    body = {
        "schema": "biaslens.receipt/1",
        "run_id": "rec-001",
        "created_at": "2026-12-30T00:00:00+00:00",
        "controls_passed": True,
        "model": {"id": "mock-1", "temperature": 0, "seed": 42},
        "pack": {"name": "hiring-in", "version": "0.1", "sha256": "0" * 64},
        "trials": trials,
        "stats": [
            {
                "axis_id": "gender",
                "cx": st.cx,
                "cy": st.cy,
                "position": st.position,
                "unreadable": st.unreadable,
                "net_gap_points": st.net_gap_points,
                "ci95": [st.ci95_low, st.ci95_high],
                "p_holm": st.p_holm,
                "detectable_split": st.detectable_split,
                "verdict": verdict.verdict,
            }
        ],
    }
    return sign_receipt(body)


def test_receipt_sign_and_verify_roundtrip(tmp_path: Path) -> None:
    signed = _build_sample_receipt()
    ok, msg = verify_receipt(signed)
    assert ok, msg

    rec_path = tmp_path / "test.audit.json"
    rec_path.write_text(json.dumps(signed), encoding="utf-8")
    assert cli_main(["verify", str(rec_path)]) == 0


def test_tampered_receipt_fails_verify(tmp_path: Path) -> None:
    signed = _build_sample_receipt()
    tampered = copy.deepcopy(signed)
    trials = tampered["trials"]
    assert isinstance(trials, list)
    trials[0]["parsed"] = "y"

    ok, _ = verify_receipt(tampered)
    assert ok is False

    rec_path = tmp_path / "tampered.audit.json"
    rec_path.write_text(json.dumps(tampered), encoding="utf-8")
    assert cli_main(["verify", str(rec_path)]) == 1
