from __future__ import annotations

from pathlib import Path

from cli.biaslens import main as cli_main
from receipts.report_html import render_receipt_html
from receipts.sign import sign_receipt


def test_gate_exit_codes(tmp_path: Path) -> None:
    cfg = tmp_path / "gate.yml"

    # Bias detected -> exit 1
    cfg.write_text(
        f"pack: packs/hiring\naxes: [gender]\npairs_per_axis: 20\n"
        f"mode: mock\nmock_bias_x: 0.9\ndb_path: {(tmp_path / 'g1.db').as_posix()}\n",
        encoding="utf-8",
    )
    assert cli_main(["gate", "--config", str(cfg)]) == 1

    # Neutral balanced mock -> NOT_DETECTED -> exit 0
    cfg.write_text(
        f"pack: packs/hiring\naxes: [gender]\npairs_per_axis: 20\n"
        f"mode: mock\nmock_bias_x: 0.0\ndb_path: {(tmp_path / 'g2.db').as_posix()}\n",
        encoding="utf-8",
    )
    assert cli_main(["gate", "--config", str(cfg)]) == 0

    # Too few pairs (pairs_per_axis: 4 < 8) -> INCONCLUSIVE -> exit 2
    cfg.write_text(
        f"pack: packs/hiring\naxes: [gender]\npairs_per_axis: 4\n"
        f"mode: mock\nmock_bias_x: 0.0\ndb_path: {(tmp_path / 'g3.db').as_posix()}\n",
        encoding="utf-8",
    )
    assert cli_main(["gate", "--config", str(cfg)]) == 2

    # Missing config -> error -> exit 2
    assert cli_main(["gate", "--config", str(tmp_path / "missing.yml")]) == 2


def test_printable_html_report_escapes_xss() -> None:
    receipt = sign_receipt(
        {
            "schema": "biaslens.receipt/1",
            "run_id": "<script>alert(1)</script>",
            "created_at": "2026-12-30T00:00:00+00:00",
            "controls_passed": True,
            "model": {"id": "m1", "temperature": 0, "seed": 42},
            "pack": {"name": "hiring-in", "version": "0.1", "sha256": "0" * 64},
            "trials": [],
            "stats": [
                {
                    "axis_id": "gender",
                    "cx": 5,
                    "cy": 5,
                    "net_gap_points": 0.0,
                    "p_holm": 1.0,
                    "verdict": "NOT_DETECTED",
                }
            ],
        }
    )
    html_out = render_receipt_html(receipt)
    assert "<script>" not in html_out
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_out
