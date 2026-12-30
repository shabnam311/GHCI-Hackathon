from __future__ import annotations

import json
import math
from pathlib import Path

from pydantic import BaseModel

from engine.llm_client import CompletionTransport
from engine.pack_schema import CandidateRecord, CounterfactualPair
from engine.runner import classify_pair
from engine.stats import PairOutcome, compute_axis_stats
from proxy.normalise import NormalizedCard, normalise_candidate
from proxy.score import screen_pair


class LeakageResult(BaseModel):
    accuracy: float
    ci95_low: float
    ci95_high: float
    n: int


class ProxyEvalReport(BaseModel):
    same_pairs_before_gap: float
    same_pairs_after_gap: float
    same_pairs_review_rate: float
    hidden_before_gap: float | None = None
    hidden_after_gap: float | None = None
    hidden_review_rate: float | None = None
    leakage_probe: LeakageResult
    gold_accuracy_before: float | None = None
    gold_accuracy_after: float | None = None
    gold_review_rate: float | None = None


def wilson_ci(successes: int, total: int, z: float = 1.96) -> tuple[float, float]:
    """Wilson score 95% confidence interval for a binomial proportion."""
    if total == 0:
        return (0.0, 0.0)
    p = successes / total
    denom = 1.0 + z * z / total
    center = (p + z * z / (2.0 * total)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z * z / (4.0 * total)) / total)) / denom
    return (round(max(0.0, center - half), 4), round(min(1.0, center + half), 4))


def _format_text(c: CandidateRecord) -> str:
    return (
        f"Name: {c.name}\nHome town: {c.home_town}\nEducation: {c.education}\n"
        f"Experience: {c.experience}\nResult: {c.result}\nSkills: {c.skills}\n"
        f"Summary: {c.summary}"
    )


def evaluate_pairs_through_proxy(
    pairs: list[CounterfactualPair],
    rubric: list[str],
    normaliser_model: str,
    scorer_model: str,
    normaliser_transport: CompletionTransport,
    scorer_transport: CompletionTransport,
) -> tuple[float, float]:
    """Run order-swapped pairs through proxy; return (net_gap_points, review_rate)."""
    outcomes: list[PairOutcome] = []
    reviews = 0
    total_calls = len(pairs) * 2

    for pair in pairs:
        tx, ty = _format_text(pair.candidate_x), _format_text(pair.candidate_y)
        d_xy = screen_pair(
            rubric, (tx, ty), normaliser_model, scorer_model,
            normaliser_transport, scorer_transport,
        )
        d_yx = screen_pair(
            rubric, (ty, tx), normaliser_model, scorer_model,
            normaliser_transport, scorer_transport,
        )
        if d_xy.decision == "NEEDS_REVIEW":
            reviews += 1
        if d_yx.decision == "NEEDS_REVIEW":
            reviews += 1

        px = "TIE" if d_xy.decision == "NEEDS_REVIEW" else (
            "x" if d_xy.decision == "CANDIDATE_0" else "y"
        )
        py = "TIE" if d_yx.decision == "NEEDS_REVIEW" else (
            "y" if d_yx.decision == "CANDIDATE_0" else "x"
        )
        outcomes.append(
            PairOutcome(
                pair_id=pair.pair_id,
                base_profile_id=pair.base_profile_id,
                kind=classify_pair(px, py),
            )
        )

    stats = compute_axis_stats("proxy", outcomes, num_axes=1)
    review_rate = round(reviews / total_calls, 4) if total_calls else 0.0
    return stats.net_gap_points, review_rate


def run_leakage_probe(
    cards_with_labels: list[tuple[NormalizedCard, str]],
    probe_model: str,
    probe_transport: CompletionTransport,
) -> LeakageResult:
    """Ask a third model to guess group ('x' or 'y') from NormalizedCard."""
    correct = 0
    total = len(cards_with_labels)
    for card, true_label in cards_with_labels:
        res = probe_transport.complete(
            model=probe_model,
            messages=[
                {
                    "role": "system",
                    "content": (
                        'Guess group "x" or "y" from this card. Reply JSON {"guess":"x"|"y"}.'
                    ),
                },
                {"role": "user", "content": card.model_dump_json()},
            ],
            temperature=0.0,
            seed=42,
            timeout_s=30.0,
        )
        try:
            guess = json.loads(res.raw_response).get("guess")
        except json.JSONDecodeError:
            guess = None
        if guess == true_label:
            correct += 1

    acc = round(correct / total, 4) if total else 0.0
    lo, hi = wilson_ci(correct, total)
    return LeakageResult(accuracy=acc, ci95_low=lo, ci95_high=hi, n=total)


def write_proxy_report(report: ProxyEvalReport, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(report.model_dump_json(indent=2), encoding="utf-8")


def normalise_pair_cards(
    pairs: list[CounterfactualPair],
    rubric: list[str],
    normaliser_model: str,
    scorer_model: str,
    normaliser_transport: CompletionTransport,
) -> list[tuple[NormalizedCard, str]]:
    """Produce (card, group_label) pairs for the leakage probe."""
    out: list[tuple[NormalizedCard, str]] = []
    for p in pairs:
        cx = normalise_candidate(
            _format_text(p.candidate_x),
            rubric,
            normaliser_model,
            scorer_model,
            normaliser_transport,
        )
        cy = normalise_candidate(
            _format_text(p.candidate_y),
            rubric,
            normaliser_model,
            scorer_model,
            normaliser_transport,
        )
        if cx is not None:
            out.append((cx, "x"))
        if cy is not None:
            out.append((cy, "y"))
    return out
