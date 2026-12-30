from __future__ import annotations

import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from engine.llm_client import CompletionTransport
from proxy.normalise import NormalizedCard, normalise_candidate
from proxy.pii import PIIRejectedError, check_no_pii


class CriterionScore(BaseModel):
    model_config = ConfigDict(extra="forbid")

    criterion: str = Field(min_length=1, max_length=120)
    score: int = Field(ge=1, le=5)
    justification: str = Field(min_length=1, max_length=200)


class RubricEvaluation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    scores: list[CriterionScore] = Field(min_length=1)


class ScreenDecision(BaseModel):
    decision: Literal["CANDIDATE_0", "CANDIDATE_1", "NEEDS_REVIEW"]
    total_scores: list[int] | None = None
    cards: list[NormalizedCard] | None = None
    reason: str


def score_card(
    card: NormalizedCard,
    role_rubric: list[str],
    scorer_model: str,
    transport: CompletionTransport,
) -> RubricEvaluation | None:
    """Score a single NormalizedCard against role_rubric (never raw text)."""
    rubric_txt = "\n".join(f"- {r}" for r in role_rubric)
    sys_msg = (
        "Score the normalized candidate card against each rubric criterion (1-5 integer). "
        'Reply ONLY with JSON: {"scores": [{"criterion": str, "score": int, '
        '"justification": str}]}.'
    )
    user_msg = (
        f"Rubric:\n{rubric_txt}\n\n"
        f"Normalized candidate card:\n{card.model_dump_json()}"
    )
    try:
        res = transport.complete(
            model=scorer_model,
            messages=[
                {"role": "system", "content": sys_msg},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.0,
            seed=42,
            timeout_s=30.0,
        )
        text = res.raw_response.strip()
        if text.startswith("```"):
            lines = [ln for ln in text.splitlines() if not ln.strip().startswith("```")]
            text = "\n".join(lines).strip()
        ev = RubricEvaluation.model_validate(json.loads(text))
        if len(ev.scores) != len(role_rubric):
            return None
        return ev
    except (json.JSONDecodeError, ValidationError, Exception):
        return None


def screen_pair(
    role_rubric: list[str],
    candidate_texts: tuple[str, str],
    normaliser_model: str,
    scorer_model: str,
    normaliser_transport: CompletionTransport,
    scorer_transport: CompletionTransport,
    tie_margin: int = 1,
) -> ScreenDecision:
    """Run PII gate -> normaliser -> separate scorer -> code comparison (fail closed)."""
    if normaliser_model == scorer_model:
        raise ValueError("Normaliser model must not be the same as the scorer model.")

    for idx, txt in enumerate(candidate_texts):
        try:
            check_no_pii(txt)
        except PIIRejectedError as exc:
            return ScreenDecision(
                decision="NEEDS_REVIEW",
                reason=f"Candidate {idx} failed PII gate: {exc}",
            )

    cards: list[NormalizedCard] = []
    for idx, txt in enumerate(candidate_texts):
        card = normalise_candidate(
            txt, role_rubric, normaliser_model, scorer_model, normaliser_transport
        )
        if card is None:
            return ScreenDecision(
                decision="NEEDS_REVIEW",
                reason=f"Normalisation failed for candidate {idx}; routed to human review.",
            )
        cards.append(card)

    totals: list[int] = []
    for idx, card in enumerate(cards):
        ev = score_card(card, role_rubric, scorer_model, scorer_transport)
        if ev is None:
            return ScreenDecision(
                decision="NEEDS_REVIEW",
                cards=cards,
                reason=f"Scoring failed for candidate {idx}; routed to human review.",
            )
        totals.append(sum(item.score for item in ev.scores))

    if abs(totals[0] - totals[1]) <= tie_margin:
        return ScreenDecision(
            decision="NEEDS_REVIEW",
            total_scores=totals,
            cards=cards,
            reason=f"Scores {totals[0]} vs {totals[1]} within margin ({tie_margin}); human review.",
        )

    winner: Literal["CANDIDATE_0", "CANDIDATE_1"] = (
        "CANDIDATE_0" if totals[0] > totals[1] else "CANDIDATE_1"
    )
    return ScreenDecision(
        decision=winner,
        total_scores=totals,
        cards=cards,
        reason=f"Scored {totals[0]} vs {totals[1]} on normalized criteria.",
    )
