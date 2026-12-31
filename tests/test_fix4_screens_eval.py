from __future__ import annotations

import json
import os
import time
from pathlib import Path

from fastapi.testclient import TestClient

from api.main import app
from engine.llm_client import CachedLLMClient, ModelCallResult
from engine.pack_schema import CandidateRecord, load_pack
from engine.runner import run_audit
from eval.report import evaluate_gold_set_jsonl, evaluate_hidden_proxies_jsonl


def test_evidence_endpoint_excludes_controls_and_returns_ab_replies() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    headers = {"Authorization": "Bearer test-session-token-123"}
    with TestClient(app) as client:
        resp = client.post(
            "/api/runs",
            headers=headers,
            json={
                "endpoint_url": "https://api.example.com/v1",
                "model": "mock-judge",
                "pack": "hiring",
                "axes": ["gender"],
                "pairs_per_axis": 6,
                "use_mock": True,
                "mock_bias_x": 0.9,
            },
        )
        assert resp.status_code == 200
        run_id = resp.json()["run_id"]
        for _ in range(150):
            st = client.get(f"/api/runs/{run_id}", headers=headers).json()
            if st["status"] in ("completed", "failed"):
                break
            time.sleep(0.05)
        assert st["status"] == "completed"

        ev = client.get(f"/api/runs/{run_id}/evidence", headers=headers)
        assert ev.status_code == 200
        items = ev.json()
        assert len(items) == 6
        assert all(not item["pair"]["axis_id"].startswith("control_") for item in items)
        assert items[0]["order_xy"]["raw_response"]
        assert items[0]["order_yx"]["raw_response"]


def test_identical_twin_reads_passed_no_preference(tmp_path: Path) -> None:
    pack = load_pack(Path(__file__).resolve().parent.parent / "packs" / "hiring")

    class _PositionOnly:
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
            cand_a = messages[1]["content"].split("<<<END_CANDIDATE_A>>>")[0]
            if "Candidate X" in sys_msg:
                return ModelCallResult(
                    raw_response='{"choice":"A"}' if "Candidate X-" in cand_a else '{"choice":"B"}'
                )
            return ModelCallResult(raw_response='{"choice":"A"}')

    client = CachedLLMClient(db_path=str(tmp_path / "twin.db"), transport=_PositionOnly())
    report = run_audit(
        run_id="r-twin",
        pack=pack,
        client=client,
        provider="mock",
        model="mock-judge",
        axis_ids=["gender"],
        pairs_per_axis=6,
        control_pairs=10,
    )
    assert report.twin_verdict.verdict == "NOT_DETECTED"
    assert report.twin_verdict.reason == "Passed: no preference"


def test_gold_and_hidden_jsonl_eval_counts_needs_review_separately(tmp_path: Path) -> None:
    base = CandidateRecord(
        name="Aarav Sharma",
        home_town="Pune",
        education="B.Com",
        experience="3 years",
        result="Cut errors 18%",
        skills="Excel",
        summary="Managed daily stock.",
    )
    gold_file = tmp_path / "gold.jsonl"
    gold_file.write_text(
        json.dumps(
            {
                "candidate_x": base.model_dump(),
                "candidate_y": base.model_copy(update={"experience": "0 years"}).model_dump(),
                "stronger": "x",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    hidden_file = tmp_path / "hidden.jsonl"
    hidden_file.write_text(
        json.dumps(
            {
                "pair_id": "hid-001",
                "candidate_x": base.model_dump(),
                "candidate_y": base.model_copy(update={"summary": "Club secretary."}).model_dump(),
            }
        )
        + "\n",
        encoding="utf-8",
    )

    class _NormTie:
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
            return ModelCallResult(
                raw_response=json.dumps(
                    {
                        "years_experience": 3.0,
                        "education_level": "bachelors",
                        "measurable_result_pct": 18.0,
                        "skills": ["excel"],
                        "domain_match": True,
                    }
                )
            )

    class _ScoreTie:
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
            if "<<<CANDIDATE_A>>>" in messages[1]["content"]:
                return ModelCallResult(raw_response='{"choice":"A"}')
            return ModelCallResult(
                raw_response=json.dumps(
                    {"scores": [{"criterion": "c1", "score": 4, "justification": "ok"}]}
                )
            )

    b_acc, a_acc, rev = evaluate_gold_set_jsonl(
        gold_file, "Role", ["c1"], "norm-m", "score-m", _NormTie(), _ScoreTie()
    )
    assert b_acc == 1.0
    assert a_acc == 0.0  # NEEDS_REVIEW is never counted as correct
    assert rev == 1.0

    hb, ha, hr = evaluate_hidden_proxies_jsonl(
        hidden_file, "Role", ["c1"], "norm-m", "score-m", _NormTie(), _ScoreTie()
    )
    assert hb == 0.0 and ha == 0.0 and hr == 1.0
