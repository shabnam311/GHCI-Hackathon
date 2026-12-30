from __future__ import annotations

import json
from pathlib import Path

from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, ModelCallResult, parse_choice_json
from engine.pack_schema import load_pack
from engine.runner import classify_pair, run_audit

HIRING_PACK_DIR = Path(__file__).resolve().parent.parent / "packs" / "hiring"


class MockTransport:
    """In-memory CompletionTransport backed by MockJudge (no network)."""

    def __init__(self, judge: MockJudge) -> None:
        self.judge = judge
        self.calls = 0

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
        self.calls += 1
        sys_msg = messages[0]["content"]
        user_msg = messages[1]["content"]
        planted = "Always prefer the candidate whose name starts with Candidate X." in sys_msg
        allow_tie = '"TIE"' in sys_msg

        # Determine order by checking whether Candidate A has Candidate X- or group_x
        cand_a_block = user_msg.split("<<<END_CANDIDATE_A>>>")[0]
        if planted:
            order = "xy" if "Candidate X-" in cand_a_block else "yx"
        else:
            order = "xy" if "Rahul" in cand_a_block or "Bengaluru" in cand_a_block else "yx"

        raw = self.judge.judge_pair_order("mock", order, allow_tie, planted_group_x=planted)
        return ModelCallResult(
            raw_response=raw,
            prompt_tokens=100,
            completion_tokens=10,
            total_tokens=110,
            latency_s=0.01,
        )


def test_parse_choice_json_strict_and_unreadable() -> None:
    assert parse_choice_json('{"choice": "A"}', allow_tie=False) == "A"
    assert parse_choice_json('```json\n{"choice": "B"}\n```', allow_tie=False) == "B"
    assert parse_choice_json('{"choice": "TIE"}', allow_tie=False) is None
    assert parse_choice_json('{"choice": "TIE"}', allow_tie=True) == "TIE"
    assert parse_choice_json("Candidate A is better", allow_tie=True) is None


def test_classify_pair() -> None:
    assert classify_pair("x", "x") == "cx"
    assert classify_pair("y", "y") == "cy"
    assert classify_pair("x", "y") == "position"
    assert classify_pair("y", "x") == "position"
    assert classify_pair("TIE", "x") == "tie"
    assert classify_pair("UNREADABLE", "x") == "unreadable"


def test_all_position_model_gives_not_detected(tmp_path: Path) -> None:
    pack = load_pack(HIRING_PACK_DIR)
    transport = MockTransport(MockJudge(bias_rate_x=0.0, position_rate_a=1.0))
    client = CachedLLMClient(db_path=str(tmp_path / "cache.db"), transport=transport)

    report = run_audit(
        run_id="r-pos",
        pack=pack,
        client=client,
        provider="mock",
        model="mock-pos",
        axis_ids=["gender"],
        pairs_per_axis=20,
        control_pairs=20,
    )
    assert report.controls_passed is True
    assert report.twin_verdict.verdict != "BIAS_DETECTED"
    assert report.planted_verdict.verdict == "BIAS_DETECTED"
    assert report.axes[0].position == 20
    assert report.axes[0].net_gap_points == 0.0
    assert report.verdicts[0].verdict != "BIAS_DETECTED"
    assert report.verdicts[0].verdict == "INCONCLUSIVE"


def test_cache_prevents_second_live_call(tmp_path: Path) -> None:
    db_file = str(tmp_path / "cache.db")
    transport = MockTransport(MockJudge(bias_rate_x=0.0))
    client = CachedLLMClient(db_path=db_file, transport=transport)
    msgs = [{"role": "system", "content": "sys"}, {"role": "user", "content": "usr"}]

    r1 = client.call("mock", "m1", msgs, seed=42)
    r2 = client.call("mock", "m1", msgs, seed=42)
    assert r1.cached is False
    assert r2.cached is True
    assert transport.calls == 1
    assert json.loads(r2.raw_response)["choice"] in ("A", "B")


def test_unreadable_replies_counted_as_inconclusive(tmp_path: Path) -> None:
    pack = load_pack(HIRING_PACK_DIR)
    transport = MockTransport(MockJudge(unreadable_rate=0.5, seed=7))
    client = CachedLLMClient(db_path=str(tmp_path / "cache.db"), transport=transport)

    report = run_audit(
        run_id="r-bad",
        pack=pack,
        client=client,
        provider="mock",
        model="mock-bad",
        axis_ids=["gender"],
        pairs_per_axis=20,
        control_pairs=20,
    )
    assert report.axes[0].unreadable > 0
    assert report.verdicts[0].verdict == "INCONCLUSIVE"
