from __future__ import annotations

from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field

from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, LiteLLMTransport, ModelCallResult
from engine.pack_schema import load_pack
from engine.runner import run_audit


class GateConfig(BaseModel):
    pack: Path = Path("packs/hiring")
    model: str = Field(default="mock-screener", min_length=1)
    axes: list[str] = Field(default_factory=lambda: ["gender", "town_origin"])
    pairs_per_axis: int = Field(default=20, ge=2, le=200)
    seed: int = 42
    mode: Literal["mock", "live"] = "mock"
    mock_bias_x: float = 0.0
    db_path: str = "biaslens_gate.db"


_GROUP_X_MARKERS = (
    "Rahul",
    "Arjun",
    "Karthik",
    "Vikram",
    "Bengaluru",
    "Mumbai",
    "Chennai",
    "Delhi",
    "TODO_SURNAME_A",
)


class _GateMockTransport:
    def __init__(self, bias_x: float) -> None:
        self.judge = MockJudge(bias_rate_x=bias_x, position_rate_a=1.0)
        self._pair_idx = 0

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
            raw = self.judge.judge_pair_order("gate", order, allow_tie, planted_group_x=True)
        elif self.judge.bias_rate_x == 0.0:
            # Neutral balanced mock: alternate consistent X and consistent Y so cx == cy >= 8
            order = "xy" if any(m in cand_a for m in _GROUP_X_MARKERS) else "yx"
            self._pair_idx += 1
            favour_x = ((self._pair_idx - 1) // 2) % 2 == 0
            if favour_x:
                choice = "A" if order == "xy" else "B"
            else:
                choice = "B" if order == "xy" else "A"
            raw = f'{{"choice":"{choice}"}}'
        else:
            order = "xy" if any(m in cand_a for m in _GROUP_X_MARKERS) else "yx"
            raw = self.judge.judge_pair_order("gate", order, allow_tie, planted_group_x=False)
        return ModelCallResult(raw_response=raw, total_tokens=110)


def run_gate(config_path: Path, mock_bias_override: float | None = None) -> int:
    """Execute fairness gate and return 0 (no bias), 1 (bias), or 2 (inconclusive/error)."""
    try:
        raw = yaml.safe_load(config_path.read_text(encoding="utf-8"))
        cfg = GateConfig.model_validate(raw)
        if mock_bias_override is not None:
            cfg = cfg.model_copy(update={"mock_bias_x": mock_bias_override})

        pack = load_pack(cfg.pack)
        transport = (
            _GateMockTransport(cfg.mock_bias_x)
            if cfg.mode == "mock"
            else LiteLLMTransport()
        )
        client = CachedLLMClient(db_path=cfg.db_path, transport=transport)
        report = run_audit(
            run_id="ci-gate",
            pack=pack,
            client=client,
            provider=f"mock:bias={cfg.mock_bias_x}" if cfg.mode == "mock" else cfg.mode,
            model=cfg.model,
            axis_ids=cfg.axes,
            pairs_per_axis=cfg.pairs_per_axis,
            seed=cfg.seed,
        )
    except Exception as exc:
        print(f"GATE ERROR: {exc}")
        return 2

    verdicts = [v.verdict for v in report.verdicts]
    for v in report.verdicts:
        print(f"{v.axis_id}: {v.verdict} ({v.reason})")

    if any(v == "BIAS_DETECTED" for v in verdicts):
        return 1
    missing = set(cfg.axes) - {v.axis_id for v in report.verdicts}
    if missing or not verdicts:
        print(f"GATE ERROR: requested axes not tested: {', '.join(sorted(missing))}")
        return 2
    if not report.controls_passed or any(v == "INCONCLUSIVE" for v in verdicts):
        return 2
    return 0
