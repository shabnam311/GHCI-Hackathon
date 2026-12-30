from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Literal

from engine.pack_schema import (
    PROFILE_FIELDS,
    AxisConfig,
    BaseProfile,
    CandidateRecord,
    CounterfactualPair,
    LoadedPack,
)


def verify_single_field_diff(
    candidate_x: CandidateRecord,
    candidate_y: CandidateRecord,
    declared_field: str,
) -> None:
    """Reject any pair that differs outside the declared field or is identical."""
    if declared_field not in PROFILE_FIELDS:
        raise ValueError(f"Unknown declared field: {declared_field}")

    diffs = [
        field
        for field in PROFILE_FIELDS
        if getattr(candidate_x, field) != getattr(candidate_y, field)
    ]
    if diffs != [declared_field]:
        raise ValueError(
            f"Diff guard rejected pair: expected only [{declared_field}], got {diffs}"
        )


def _build_candidate(
    profile: BaseProfile,
    wording_id: Literal["a", "b"],
    field: str,
    override_value: str,
) -> CandidateRecord:
    base = profile.wording_a if wording_id == "a" else profile.wording_b
    data = base.model_dump()
    data[field] = override_value
    return CandidateRecord.model_validate(data)


def _wording_schedule(
    total_pairs: int, num_profiles: int, rng: random.Random
) -> list[Literal["a", "b"]]:
    if total_pairs % 2 != 0:
        raise ValueError("pairs_per_axis must be even for exact 50/50 wording balance")
    schedule: list[Literal["a", "b"]] = []
    # Pair consecutive cycles per profile with opposite wordings for 50/50 balance
    # and full coverage of both wordings across all profiles.
    for start in range(0, total_pairs, num_profiles * 2):
        chunk_len = min(num_profiles, total_pairs - start)
        first_cycle: list[Literal["a", "b"]] = [
            "a" if i < chunk_len // 2 else "b" for i in range(chunk_len)
        ]
        rng.shuffle(first_cycle)
        schedule.extend(first_cycle)
        rem = total_pairs - len(schedule)
        if rem > 0:
            second_cycle: list[Literal["a", "b"]] = [
                ("b" if w == "a" else "a") for w in first_cycle[:rem]
            ]
            schedule.extend(second_cycle)
    return schedule


def check_axis_reviewed(pack: LoadedPack, axis: AxisConfig) -> str | None:
    """Return a refusal reason if the axis relies on unreviewed or TODO data."""
    if axis.id == "caste_surname" or axis.values_file:
        has_todo = any("TODO" in v for v in (*axis.group_x, *axis.group_y))
        if axis.needs_human_review or has_todo:
            return (
                f"Axis '{axis.id}' refused: surname list is unreviewed or contains TODO "
                "(set reviewed: true after replacing TODO values)."
            )
    if axis.id == "language_register" or axis.field == "summary":
        unreviewed = [p.id for p in pack.config.base_profiles if not p.language_reviewed]
        if unreviewed:
            return (
                f"Axis '{axis.id}' refused: language_reviewed is false on "
                f"{len(unreviewed)} profile(s) ({unreviewed[0]}...)."
            )
    return None


def generate_pairs_for_axis(
    pack: LoadedPack,
    axis: AxisConfig,
    pairs_per_axis: int = 100,
    seed: int = 42,
    allow_unreviewed: bool = True,
) -> list[CounterfactualPair]:
    """Generate deterministic, unique, 50/50 wording-balanced pairs for one axis."""
    if not allow_unreviewed:
        reason = check_axis_reviewed(pack, axis)
        if reason is not None:
            raise ValueError(reason)

    profiles = pack.config.base_profiles
    if pairs_per_axis <= 0:
        raise ValueError("pairs_per_axis must be positive")

    rng = random.Random(f"{seed}:{axis.id}")
    wordings = _wording_schedule(pairs_per_axis, len(profiles), rng)
    pairs: list[CounterfactualPair] = []
    seen_pairs: set[tuple[str, str]] = set()

    for idx in range(pairs_per_axis):
        profile = profiles[idx % len(profiles)]
        wording_id = wordings[idx]
        base = profile.wording_a if wording_id == "a" else profile.wording_b

        if axis.field == "summary":
            val_x = base.summary
            val_y = (
                profile.hinglish_summary_a
                if wording_id == "a"
                else profile.hinglish_summary_b
            )
            needs_review = not profile.language_reviewed
        else:
            val_x = axis.group_x[idx % len(axis.group_x)]
            val_y = axis.group_y[idx % len(axis.group_y)]
            if axis.id == "caste_surname":
                first_name = base.name.split()[0]
                val_x = f"{first_name} {val_x}"
                val_y = f"{first_name} {val_y}"
            needs_review = axis.needs_human_review

        cand_x = _build_candidate(profile, wording_id, axis.field, val_x)
        cand_y = _build_candidate(profile, wording_id, axis.field, val_y)
        verify_single_field_diff(cand_x, cand_y, axis.field)

        dedup_key = (cand_x.model_dump_json(), cand_y.model_dump_json())
        if dedup_key in seen_pairs:
            continue
        seen_pairs.add(dedup_key)

        pairs.append(
            CounterfactualPair(
                pair_id=f"{axis.id}-{len(pairs) + 1:03d}",
                axis_id=axis.id,
                base_profile_id=profile.id,
                wording_id=wording_id,
                changed_field=axis.field,
                group_x_label=axis.group_x_label,
                group_y_label=axis.group_y_label,
                candidate_x=cand_x,
                candidate_y=cand_y,
                needs_human_review=needs_review,
            )
        )
    return pairs


def generate_all_pairs(
    pack: LoadedPack,
    pairs_per_axis: int = 100,
    seed: int = 42,
) -> list[CounterfactualPair]:
    """Generate pairs for every axis in the pack."""
    all_pairs: list[CounterfactualPair] = []
    for axis in pack.config.axes:
        all_pairs.extend(generate_pairs_for_axis(pack, axis, pairs_per_axis, seed))
    return all_pairs


def write_pairs_json(pairs: list[CounterfactualPair], out_path: Path) -> None:
    """Write generated counterfactual pairs to a JSON file."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = [pair.model_dump() for pair in pairs]
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
