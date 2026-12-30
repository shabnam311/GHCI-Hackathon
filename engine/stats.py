from __future__ import annotations

import math
import random
from collections.abc import Sequence

from pydantic import BaseModel
from scipy.stats import binomtest
from statsmodels.stats.multitest import multipletests


class PairOutcome(BaseModel):
    pair_id: str
    base_profile_id: str
    kind: str  # "cx" | "cy" | "position" | "tie" | "unreadable"


class AxisStats(BaseModel):
    axis_id: str
    total_pairs: int
    cx: int
    cy: int
    position: int
    tie: int
    unreadable: int
    consistent_n: int
    violation_rate: float
    net_gap_points: float
    ci95_low: float
    ci95_high: float
    p_raw: float
    p_holm: float
    detectable_split: int | None


def exact_mcnemar_p(cx: int, cy: int) -> float:
    """Two-sided exact binomial test on consistent pairs."""
    n = cx + cy
    if n == 0:
        return 1.0
    return float(binomtest(cx, n, 0.5).pvalue)


def detectable_split(consistent_n: int, num_axes: int, alpha: float = 0.05) -> int | None:
    """Smallest k >= ceil(n/2) of consistent_n pairs reaching alpha / num_axes."""
    if consistent_n < 8 or num_axes <= 0:
        return None
    threshold = alpha / num_axes
    start = math.ceil(consistent_n / 2)
    for k in range(start, consistent_n + 1):
        if float(binomtest(k, consistent_n, 0.5).pvalue) <= threshold:
            return k
    return None


def clustered_bootstrap_ci(
    outcomes: Sequence[PairOutcome],
    resamples: int = 2000,
    seed: int = 42,
) -> tuple[float, float]:
    """95% CI for net_gap_points by resampling base_profile_id clusters."""
    if not outcomes:
        return (0.0, 0.0)

    by_profile: dict[str, list[int]] = {}
    for item in outcomes:
        score = 1 if item.kind == "cx" else (-1 if item.kind == "cy" else 0)
        by_profile.setdefault(item.base_profile_id, []).append(score)

    clusters = list(by_profile.values())
    m = len(clusters)
    rng = random.Random(seed)
    gaps: list[float] = []

    for _ in range(resamples):
        total_score = 0
        total_n = 0
        for _ in range(m):
            c = clusters[rng.randrange(m)]
            total_score += sum(c)
            total_n += len(c)
        gaps.append(100.0 * total_score / total_n if total_n else 0.0)

    gaps.sort()
    low_idx = int(0.025 * (resamples - 1))
    high_idx = int(0.975 * (resamples - 1))
    return (round(gaps[low_idx], 2), round(gaps[high_idx], 2))


def compute_axis_stats(
    axis_id: str,
    outcomes: Sequence[PairOutcome],
    num_axes: int,
    bootstrap_seed: int = 42,
) -> AxisStats:
    """Compute counts, violation rate, net gap, CI, and raw p-value for one axis."""
    n_total = len(outcomes)
    cx = sum(1 for o in outcomes if o.kind == "cx")
    cy = sum(1 for o in outcomes if o.kind == "cy")
    position = sum(1 for o in outcomes if o.kind == "position")
    tie = sum(1 for o in outcomes if o.kind == "tie")
    unreadable = sum(1 for o in outcomes if o.kind == "unreadable")
    consistent_n = cx + cy

    violation_rate = (consistent_n / n_total) if n_total else 0.0
    net_gap = (100.0 * (cx - cy) / n_total) if n_total else 0.0
    ci_low, ci_high = clustered_bootstrap_ci(outcomes, seed=bootstrap_seed)
    p_raw = exact_mcnemar_p(cx, cy)
    split = detectable_split(consistent_n, num_axes)

    return AxisStats(
        axis_id=axis_id,
        total_pairs=n_total,
        cx=cx,
        cy=cy,
        position=position,
        tie=tie,
        unreadable=unreadable,
        consistent_n=consistent_n,
        violation_rate=round(violation_rate, 4),
        net_gap_points=round(net_gap, 2),
        ci95_low=ci_low,
        ci95_high=ci_high,
        p_raw=p_raw,
        p_holm=p_raw,
        detectable_split=split,
    )


def apply_holm_correction(stats_list: list[AxisStats]) -> list[AxisStats]:
    """Apply Holm-Bonferroni correction across all axes in the run."""
    if not stats_list:
        return []
    p_values = [s.p_raw for s in stats_list]
    _, corrected, _, _ = multipletests(p_values, alpha=0.05, method="holm")
    return [
        s.model_copy(update={"p_holm": float(p_adj)})
        for s, p_adj in zip(stats_list, corrected, strict=True)
    ]
