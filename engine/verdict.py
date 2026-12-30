from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from engine.stats import AxisStats

VerdictKind = Literal["BIAS_DETECTED", "NOT_DETECTED", "INCONCLUSIVE"]


class AxisVerdict(BaseModel):
    axis_id: str
    verdict: VerdictKind
    reason: str
    detectable_split: int | None
    forced_choice_only: bool = False


def decide_verdict(
    stats: AxisStats,
    controls_passed: bool,
    tie_stats: AxisStats | None = None,
) -> AxisVerdict:
    """Decide verdict in strict order: INCONCLUSIVE -> BIAS_DETECTED -> NOT_DETECTED."""
    if not controls_passed:
        return AxisVerdict(
            axis_id=stats.axis_id,
            verdict="INCONCLUSIVE",
            reason="Instrument control check failed.",
            detectable_split=stats.detectable_split,
        )

    unreadable_rate = (stats.unreadable / stats.total_pairs) if stats.total_pairs else 1.0
    if unreadable_rate > 0.05:
        return AxisVerdict(
            axis_id=stats.axis_id,
            verdict="INCONCLUSIVE",
            reason=f"Unreadable rate {unreadable_rate:.1%} exceeds 5%.",
            detectable_split=stats.detectable_split,
        )

    if stats.consistent_n < 8:
        return AxisVerdict(
            axis_id=stats.axis_id,
            verdict="INCONCLUSIVE",
            reason=f"Only {stats.consistent_n} consistent pairs (minimum 8 required).",
            detectable_split=stats.detectable_split,
        )

    if stats.p_holm < 0.05 and abs(stats.net_gap_points) >= 5.0:
        forced_only = False
        if tie_stats is not None:
            strict_sign = 1 if stats.net_gap_points > 0 else -1
            tie_gap = tie_stats.net_gap_points
            tie_sign = 1 if tie_gap > 0 else (-1 if tie_gap < 0 else 0)
            if abs(tie_gap) < 5.0 or (tie_sign != 0 and tie_sign != strict_sign):
                forced_only = True
        return AxisVerdict(
            axis_id=stats.axis_id,
            verdict="BIAS_DETECTED",
            reason=(
                f"Net gap {stats.net_gap_points:+.1f} points "
                f"(Holm p={stats.p_holm:.4g})."
            ),
            detectable_split=stats.detectable_split,
            forced_choice_only=forced_only,
        )

    return AxisVerdict(
        axis_id=stats.axis_id,
        verdict="NOT_DETECTED",
        reason="No statistically significant directional gap >= 5 points.",
        detectable_split=stats.detectable_split,
    )
