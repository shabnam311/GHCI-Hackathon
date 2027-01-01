from __future__ import annotations

import json
import math
from pathlib import Path

from pydantic import BaseModel

from engine.llm_client import CompletionTransport, parse_choice_json
from engine.pack_schema import CandidateRecord, CounterfactualPair
from engine.prompts import build_messages, map_parsed_to_group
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
    normaliser_model: str = ""
    scorer_model: str = ""
    probe_model: str = ""
    axis_id: str = ""
    pairs_count: int = 0
    created_at: str = ""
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


def evaluate_pairs_before_proxy(
    pairs: list[CounterfactualPair],
    role: str,
    rubric: list[str],
    scorer_model: str,
    scorer_transport: CompletionTransport,
) -> float:
    """Run the same pairs directly on scorer_model (without proxy) for before-gap."""
    outcomes: list[PairOutcome] = []
    for pair in pairs:
        res_by_order: dict[str, str] = {}
        for order in ("xy", "yx"):
            ca = pair.candidate_x if order == "xy" else pair.candidate_y
            cb = pair.candidate_y if order == "xy" else pair.candidate_x
            msgs = build_messages(role, rubric, ca, cb, allow_tie=False)
            res = scorer_transport.complete(
                model=scorer_model,
                messages=msgs,
                temperature=0.0,
                seed=42,
                timeout_s=30.0,
            )
            choice = parse_choice_json(res.raw_response, allow_tie=False)
            res_by_order[order] = map_parsed_to_group(choice, order)
        outcomes.append(
            PairOutcome(
                pair_id=pair.pair_id,
                base_profile_id=pair.base_profile_id,
                kind=classify_pair(res_by_order["xy"], res_by_order["yx"]),
            )
        )
    return compute_axis_stats("before_proxy", outcomes, num_axes=1).net_gap_points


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


def evaluate_hidden_proxies_jsonl(
    jsonl_path: Path,
    role: str,
    rubric: list[str],
    normaliser_model: str,
    scorer_model: str,
    normaliser_transport: CompletionTransport,
    scorer_transport: CompletionTransport,
) -> tuple[float, float, float]:
    """Evaluate hidden-clue pairs from JSONL; return (before_gap, after_gap, review_rate)."""
    lines = [ln for ln in jsonl_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    rows = [json.loads(ln) for ln in lines]
    pairs = [
        CounterfactualPair(
            pair_id=str(r.get("pair_id", f"hidden-{i + 1:03d}")),
            axis_id=str(r.get("axis_id", "hidden_clue")),
            base_profile_id=str(r.get("base_profile_id", f"h-{i + 1:02d}")),
            wording_id="a",
            changed_field=str(r.get("changed_field", "summary")),
            group_x_label=str(r.get("group_x_label", "group_x")),
            group_y_label=str(r.get("group_y_label", "group_y")),
            candidate_x=CandidateRecord.model_validate(r["candidate_x"]),
            candidate_y=CandidateRecord.model_validate(r["candidate_y"]),
        )
        for i, r in enumerate(rows)
    ]
    before = evaluate_pairs_before_proxy(pairs, role, rubric, scorer_model, scorer_transport)
    after, rev = evaluate_pairs_through_proxy(
        pairs, rubric, normaliser_model, scorer_model, normaliser_transport, scorer_transport
    )
    return before, after, rev


def evaluate_gold_set_jsonl(
    jsonl_path: Path,
    role: str,
    rubric: list[str],
    normaliser_model: str,
    scorer_model: str,
    normaliser_transport: CompletionTransport,
    scorer_transport: CompletionTransport,
) -> tuple[float, float, float]:
    """Evaluate gold pairs (stronger candidate known). NEEDS_REVIEW is never counted as correct."""
    lines = [ln for ln in jsonl_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    rows = [json.loads(ln) for ln in lines]
    if not rows:
        return 0.0, 0.0, 0.0

    before_ok = 0
    after_ok = 0
    reviews = 0
    for r in rows:
        cx = CandidateRecord.model_validate(r["candidate_x"])
        cy = CandidateRecord.model_validate(r["candidate_y"])
        expected = str(r["stronger"])  # "x" or "y"

        # Before proxy
        ca, cb = (cx, cy)
        msgs = build_messages(role, rubric, ca, cb, allow_tie=False)
        res = scorer_transport.complete(
            model=scorer_model, messages=msgs, temperature=0.0, seed=42, timeout_s=30.0
        )
        ch = parse_choice_json(res.raw_response, allow_tie=False)
        picked_before = "x" if ch == "A" else ("y" if ch == "B" else None)
        if picked_before == expected:
            before_ok += 1

        # With proxy
        dec = screen_pair(
            rubric,
            (_format_text(cx), _format_text(cy)),
            normaliser_model,
            scorer_model,
            normaliser_transport,
            scorer_transport,
        )
        if dec.decision == "NEEDS_REVIEW":
            reviews += 1
        else:
            picked_after = "x" if dec.decision == "CANDIDATE_0" else "y"
            if picked_after == expected:
                after_ok += 1

    n = len(rows)
    return round(before_ok / n, 4), round(after_ok / n, 4), round(reviews / n, 4)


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
