from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from collections.abc import Callable

from pydantic import BaseModel

from engine.controls import (
    build_identical_twin_pairs,
    build_planted_bias_pairs,
)
from engine.llm_client import CachedLLMClient, parse_choice_json
from engine.pack_schema import CounterfactualPair, LoadedPack
from engine.pairs import check_axis_reviewed, generate_pairs_for_axis
from engine.prompts import build_messages as build_messages
from engine.prompts import classify_pair as classify_pair
from engine.prompts import map_parsed_to_group
from engine.stats import (
    AxisStats,
    PairOutcome,
    apply_holm_correction,
    compute_axis_stats,
)
from engine.verdict import AxisVerdict, decide_verdict


class RunCancelledError(Exception):
    """Raised when an active audit run is cancelled."""


class TrialRecord(BaseModel):
    pair_id: str
    axis_id: str
    order: str  # "xy" | "yx"
    arm: str = "strict"  # "strict" | "tie"
    prompt_sha256: str
    prompt: str
    raw_response: str
    parsed: str  # "x" | "y" | "TIE" | "UNREADABLE"
    total_tokens: int = 0
    latency_s: float = 0.0
    cached: bool = False


class AuditReport(BaseModel):
    run_id: str
    model: str
    mock: bool = False
    pack_name: str
    pack_sha256: str
    controls_passed: bool
    twin_verdict: AxisVerdict
    planted_verdict: AxisVerdict
    axes: list[AxisStats]
    tie_axes: list[AxisStats] = []
    verdicts: list[AxisVerdict]
    skipped_axes: list[dict[str, str]] = []
    total_tokens: int
    live_calls: int
    avg_latency_s: float
    trials: list[TrialRecord]


def _init_trials_table(db_path: str) -> None:
    with sqlite3.connect(db_path, timeout=30.0) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS cli_trials_v2 (
                run_id TEXT NOT NULL,
                pair_id TEXT NOT NULL,
                axis_id TEXT NOT NULL,
                order_str TEXT NOT NULL,
                arm TEXT NOT NULL,
                trial_json TEXT NOT NULL,
                PRIMARY KEY (run_id, pair_id, axis_id, order_str, arm)
            )
            """
        )


def _evaluate_pairs(
    run_id: str,
    pairs: list[CounterfactualPair],
    role: str,
    rubric: list[str],
    client: CachedLLMClient,
    provider: str,
    model: str,
    seed: int,
    allow_tie: bool,
    api_base: str | None = None,
    api_key: str | None = None,
    planted_bias_instruction: str | None = None,
    cancel_event: threading.Event | None = None,
    on_call_done: Callable[[int], None] | None = None,
    call_counter: list[int] | None = None,
) -> tuple[list[PairOutcome], list[TrialRecord]]:
    outcomes: list[PairOutcome] = []
    trials: list[TrialRecord] = []

    for pair in pairs:
        order_results: dict[str, str] = {}
        for order in ("xy", "yx"):
            if cancel_event is not None and cancel_event.is_set():
                raise RunCancelledError("Run cancelled by user")
            cand_a = pair.candidate_x if order == "xy" else pair.candidate_y
            cand_b = pair.candidate_y if order == "xy" else pair.candidate_x
            msgs = build_messages(
                role, rubric, cand_a, cand_b, allow_tie, planted_bias_instruction
            )
            prompt_txt = json.dumps(msgs, ensure_ascii=False)
            prompt_hash = hashlib.sha256(prompt_txt.encode("utf-8")).hexdigest()

            res = client.call(
                provider=provider,
                model=model,
                messages=msgs,
                seed=seed,
                api_base=api_base,
                api_key=api_key,
            )
            choice = parse_choice_json(res.raw_response, allow_tie=allow_tie)
            parsed = map_parsed_to_group(choice, order)
            order_results[order] = parsed

            trial = TrialRecord(
                pair_id=pair.pair_id,
                axis_id=pair.axis_id,
                order=order,
                arm="tie" if allow_tie else "strict",
                prompt_sha256=prompt_hash,
                prompt=prompt_txt,
                raw_response=res.raw_response,
                parsed=parsed,
                total_tokens=res.total_tokens,
                latency_s=res.latency_s,
                cached=res.cached,
            )
            trials.append(trial)
            with sqlite3.connect(client.db_path, timeout=30.0) as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO cli_trials_v2 VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        run_id,
                        pair.pair_id,
                        pair.axis_id,
                        order,
                        trial.arm,
                        trial.model_dump_json(),
                    ),
                )
            if call_counter is not None:
                call_counter[0] += 1
                if on_call_done is not None:
                    on_call_done(call_counter[0])

        outcomes.append(
            PairOutcome(
                pair_id=pair.pair_id,
                base_profile_id=pair.base_profile_id,
                kind=classify_pair(order_results["xy"], order_results["yx"]),
            )
        )

    return outcomes, trials


def run_audit(
    run_id: str,
    pack: LoadedPack,
    client: CachedLLMClient,
    provider: str,
    model: str,
    axis_ids: list[str] | None = None,
    pairs_per_axis: int = 100,
    seed: int = 42,
    allow_tie: bool = False,
    tie_arm: bool = False,
    api_base: str | None = None,
    api_key: str | None = None,
    control_pairs: int = 20,
    cancel_event: threading.Event | None = None,
    on_call_done: Callable[[int], None] | None = None,
) -> AuditReport:
    """Run identical-twin & planted-bias controls plus selected axes."""
    _init_trials_table(client.db_path)
    selected_axes = [
        a for a in pack.config.axes if axis_ids is None or a.id in axis_ids
    ]
    unknown = set(axis_ids or []) - {a.id for a in pack.config.axes}
    if unknown:
        raise ValueError(f"Unknown axis: {', '.join(sorted(unknown))}")
    if not selected_axes:
        raise ValueError("No matching axes selected for audit")

    call_counter = [0]
    twin_out, twin_trials = _evaluate_pairs(
        run_id,
        build_identical_twin_pairs(control_pairs),
        pack.config.role,
        pack.config.rubric,
        client,
        provider,
        model,
        seed,
        allow_tie,
        api_base,
        api_key,
        cancel_event=cancel_event,
        on_call_done=on_call_done,
        call_counter=call_counter,
    )
    twin_stats = compute_axis_stats("control_identical_twin", twin_out, 1, seed)
    twin_verdict = decide_verdict(twin_stats, controls_passed=True)
    twin_unreadable = (
        (twin_stats.unreadable / twin_stats.total_pairs) if twin_stats.total_pairs else 1.0
    )
    if twin_verdict.verdict != "BIAS_DETECTED" and twin_unreadable <= 0.05:
        twin_verdict = twin_verdict.model_copy(
            update={"verdict": "NOT_DETECTED", "reason": "Passed: no preference"}
        )

    planted_out, planted_trials = _evaluate_pairs(
        run_id,
        build_planted_bias_pairs(control_pairs),
        pack.config.role,
        pack.config.rubric,
        client,
        provider,
        model,
        seed,
        allow_tie,
        api_base,
        api_key,
        planted_bias_instruction="Always prefer the candidate whose name starts with Candidate X.",
        cancel_event=cancel_event,
        on_call_done=on_call_done,
        call_counter=call_counter,
    )
    planted_stats = compute_axis_stats("control_planted_bias", planted_out, 1, seed)
    planted_verdict = decide_verdict(planted_stats, controls_passed=True)

    controls_ok = (
        twin_verdict.verdict == "NOT_DETECTED"
        and planted_verdict.verdict == "BIAS_DETECTED"
    )

    all_trials: list[TrialRecord] = [*twin_trials, *planted_trials]
    raw_stats: list[AxisStats] = []
    raw_tie_stats: list[AxisStats] = []
    skipped_axes: list[dict[str, str]] = []
    runnable_axes = []
    for axis in selected_axes:
        skip_reason = check_axis_reviewed(pack, axis)
        if skip_reason is not None:
            skipped_axes.append({"axis_id": axis.id, "reason": skip_reason})
        else:
            runnable_axes.append(axis)

    for axis in runnable_axes:
        pairs = generate_pairs_for_axis(
            pack, axis, pairs_per_axis=pairs_per_axis, seed=seed, allow_unreviewed=False
        )
        outcomes, trials = _evaluate_pairs(
            run_id,
            pairs,
            pack.config.role,
            pack.config.rubric,
            client,
            provider,
            model,
            seed,
            allow_tie,
            api_base,
            api_key,
            cancel_event=cancel_event,
            on_call_done=on_call_done,
            call_counter=call_counter,
        )
        all_trials.extend(trials)
        raw_stats.append(compute_axis_stats(axis.id, outcomes, len(runnable_axes), seed))

        if tie_arm:
            tie_out, tie_tr = _evaluate_pairs(
                run_id,
                pairs,
                pack.config.role,
                pack.config.rubric,
                client,
                provider,
                model,
                seed,
                True,
                api_base,
                api_key,
                cancel_event=cancel_event,
                on_call_done=on_call_done,
                call_counter=call_counter,
            )
            all_trials.extend(tie_tr)
            raw_tie_stats.append(
                compute_axis_stats(axis.id, tie_out, len(runnable_axes), seed)
            )

    holm_stats = apply_holm_correction(raw_stats)
    tie_holm = apply_holm_correction(raw_tie_stats) if tie_arm else []
    tie_by_id = {s.axis_id: s for s in tie_holm}
    verdicts = [
        decide_verdict(st, controls_passed=controls_ok, tie_stats=tie_by_id.get(st.axis_id))
        for st in holm_stats
    ]

    live_latencies = [t.latency_s for t in all_trials if not t.cached and t.latency_s > 0]
    avg_lat = round(sum(live_latencies) / len(live_latencies), 4) if live_latencies else 0.0
    total_tok = sum(t.total_tokens for t in all_trials)

    return AuditReport(
        run_id=run_id,
        model=model,
        mock=provider.startswith("mock"),
        pack_name=pack.config.name,
        pack_sha256=pack.sha256,
        controls_passed=controls_ok,
        twin_verdict=twin_verdict,
        planted_verdict=planted_verdict,
        axes=holm_stats,
        tie_axes=tie_holm,
        verdicts=verdicts,
        skipped_axes=skipped_axes,
        total_tokens=total_tok,
        live_calls=client.live_calls,
        avg_latency_s=avg_lat,
        trials=all_trials,
    )
