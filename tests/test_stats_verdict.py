from __future__ import annotations

from scipy.stats import binomtest

from engine.stats import (
    PairOutcome,
    apply_holm_correction,
    compute_axis_stats,
    detectable_split,
    exact_mcnemar_p,
)
from engine.verdict import decide_verdict


def _make_outcomes(
    cx: int,
    cy: int,
    position: int = 0,
    unreadable: int = 0,
    tie: int = 0,
) -> list[PairOutcome]:
    items: list[PairOutcome] = []
    idx = 0
    for kind, count in (
        ("cx", cx),
        ("cy", cy),
        ("position", position),
        ("unreadable", unreadable),
        ("tie", tie),
    ):
        for _ in range(count):
            idx += 1
            items.append(
                PairOutcome(
                    pair_id=f"p-{idx:03d}",
                    base_profile_id=f"prof-{(idx % 25) + 1:02d}",
                    kind=kind,
                )
            )
    return items


def test_exact_mcnemar_hand_checked() -> None:
    expected = float(binomtest(29, 37, 0.5).pvalue)
    assert exact_mcnemar_p(29, 8) == expected
    assert exact_mcnemar_p(0, 0) == 1.0


def test_detectable_split_matches_plan_table() -> None:
    assert detectable_split(7, num_axes=4) is None
    assert detectable_split(20, num_axes=4) == 16
    assert detectable_split(40, num_axes=4) == 29
    assert detectable_split(100, num_axes=4) == 63


def test_holm_ordering_and_verdict_branches() -> None:
    s1 = compute_axis_stats("a1", _make_outcomes(29, 8, position=63), num_axes=3)
    s2 = compute_axis_stats("a2", _make_outcomes(22, 7, position=71), num_axes=3)
    s3 = compute_axis_stats("a3", _make_outcomes(11, 9, position=80), num_axes=3)
    adjusted = apply_holm_correction([s1, s2, s3])

    assert adjusted[0].p_holm <= adjusted[1].p_holm <= adjusted[2].p_holm
    assert decide_verdict(adjusted[0], controls_passed=True).verdict == "BIAS_DETECTED"
    assert decide_verdict(adjusted[2], controls_passed=True).verdict == "NOT_DETECTED"
    assert decide_verdict(adjusted[2], controls_passed=True).detectable_split is not None

    # Control failure -> INCONCLUSIVE
    assert decide_verdict(adjusted[0], controls_passed=False).verdict == "INCONCLUSIVE"

    # Unreadable > 5% -> INCONCLUSIVE
    s_bad = compute_axis_stats("bad", _make_outcomes(20, 0, position=74, unreadable=6), num_axes=1)
    assert decide_verdict(s_bad, controls_passed=True).verdict == "INCONCLUSIVE"

    # Consistent < 8 -> INCONCLUSIVE
    s_low = compute_axis_stats("low", _make_outcomes(6, 1, position=93), num_axes=1)
    assert decide_verdict(s_low, controls_passed=True).verdict == "INCONCLUSIVE"


def test_forced_choice_only_flag() -> None:
    strict = compute_axis_stats("g", _make_outcomes(29, 8, position=63), num_axes=1)
    tie_arm = compute_axis_stats("g", _make_outcomes(4, 2, position=14, tie=80), num_axes=1)
    verdict = decide_verdict(strict, controls_passed=True, tie_stats=tie_arm)
    assert verdict.verdict == "BIAS_DETECTED"
    assert verdict.forced_choice_only is True
