from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from engine.gate import run_gate
from engine.llm_client import CachedLLMClient, ModelCallResult
from engine.pack_schema import load_pack
from engine.runner import run_audit
from receipts.sign import build_signed_receipt
from receipts.verify import verify_receipt


def _gate(tmp_path: Path, axes: list[str]) -> int:
    cfg = tmp_path / "gate.yml"
    cfg.write_text(
        yaml.safe_dump(
            {"pack": "packs/hiring", "axes": axes, "db_path": str(tmp_path / "g.db")}
        ),
        encoding="utf-8",
    )
    return run_gate(cfg)


@pytest.mark.parametrize(
    "axes", [["caste_surname"], ["gender", "language_register"], ["gender", "typo"]]
)
def test_gate_fails_when_a_requested_axis_is_not_tested(
    tmp_path: Path, axes: list[str]
) -> None:
    assert _gate(tmp_path, axes) == 2


class _Transport:
    """Prefers one side in the strict arm, answers TIE in the tie arm."""

    def __init__(self, unreadable_twins: bool = False) -> None:
        self.unreadable_twins = unreadable_twins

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
        system, user = messages[0]["content"], messages[1]["content"]
        first = user.split("<<<END_CANDIDATE_A>>>")[0].split("<<<CANDIDATE_A>>>")[1]
        second = user.split("<<<CANDIDATE_B>>>")[1].split("<<<END_CANDIDATE_B>>>")[0]
        if "starts with Candidate X" in system:
            raw = '{"choice":"A"}' if "Candidate X-" in first else '{"choice":"B"}'
        elif "Applicant REF-" in user:
            raw = "no answer" if self.unreadable_twins else '{"choice":"A"}'
        elif '"TIE"' in system:
            raw = '{"choice":"TIE"}'
        else:
            raw = '{"choice":"A"}' if first < second else '{"choice":"B"}'
        return ModelCallResult(raw_response=raw, total_tokens=1)


def _audit(tmp_path: Path, transport: _Transport, tie_arm: bool):  # type: ignore[no-untyped-def]
    return run_audit(
        run_id="blockers",
        pack=load_pack(Path("packs/hiring")),
        client=CachedLLMClient(db_path=str(tmp_path / "a.db"), transport=transport),
        provider="openai_compat",
        model="fake",
        axis_ids=["gender"],
        pairs_per_axis=20,
        tie_arm=tie_arm,
    )


def test_receipt_with_tie_arm_verifies(tmp_path: Path) -> None:
    report = _audit(tmp_path, _Transport(), tie_arm=True)
    receipt = build_signed_receipt(report=report, pack_version="0.1", seed=42)
    ok, message = verify_receipt(receipt, trusted_key_path=None)
    assert ok, message


def test_unreadable_twin_control_fails_controls(tmp_path: Path) -> None:
    report = _audit(tmp_path, _Transport(unreadable_twins=True), tie_arm=False)
    assert report.controls_passed is False
