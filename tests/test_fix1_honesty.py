from __future__ import annotations

import json
import os
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import app
from engine.controls import MockJudge
from engine.llm_client import CachedLLMClient, ModelCallResult
from engine.pack_schema import load_pack
from engine.pairs import check_axis_reviewed, generate_pairs_for_axis
from engine.runner import run_audit
from eval.report import evaluate_pairs_before_proxy
from receipts.report_html import render_receipt_html
from receipts.sign import sign_receipt
from receipts.verify import verify_receipt

HIRING_PACK_DIR = Path(__file__).resolve().parent.parent / "packs" / "hiring"


def test_mock_run_forces_mock_judge_and_labels_receipt_and_html() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    headers = {"Authorization": "Bearer test-session-token-123"}
    with TestClient(app) as client:
        resp = client.post(
            "/api/runs",
            headers=headers,
            json={
                "endpoint_url": "https://api.example.com/v1",
                "model": "gpt-real-model",
                "pack": "hiring",
                "axes": ["gender"],
                "pairs_per_axis": 10,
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

        res = client.get(f"/api/runs/{run_id}/results", headers=headers).json()
        assert res["mock"] is True
        assert res["model"] == "mock-judge"

        rec = client.get(f"/api/runs/{run_id}/receipt", headers=headers).json()
        assert rec["mock"] is True
        assert rec["model"]["id"] == "mock-judge"

        ok, msg = verify_receipt(rec)
        assert ok
        assert "MOCK" in msg
        assert "MOCK" in render_receipt_html(rec)


def test_unreviewed_caste_and_language_axes_refused_and_skipped(tmp_path: Path) -> None:
    pack = load_pack(HIRING_PACK_DIR)
    caste = next(a for a in pack.config.axes if a.id == "caste_surname")
    lang = next(a for a in pack.config.axes if a.id == "language_register")

    assert check_axis_reviewed(pack, caste) is not None
    assert check_axis_reviewed(pack, lang) is not None

    with pytest.raises(ValueError, match="refused"):
        generate_pairs_for_axis(pack, caste, pairs_per_axis=10, allow_unreviewed=False)
    with pytest.raises(ValueError, match="refused"):
        generate_pairs_for_axis(pack, lang, pairs_per_axis=10, allow_unreviewed=False)

    # Mock transport so run_audit completes controls and skips unreviewed axes
    class _TwinNeutral:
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
            if "Candidate X-" in cand_a:
                return ModelCallResult(raw_response='{"choice":"A"}')
            if "Candidate X-" in messages[1]["content"]:
                return ModelCallResult(raw_response='{"choice":"B"}')
            if "Rahul" in sys_msg:
                return ModelCallResult(raw_response='{"choice":"A"}')
            return ModelCallResult(raw_response='{"choice":"A"}')

    client = CachedLLMClient(db_path=str(tmp_path / "skip.db"), transport=_TwinNeutral())
    report = run_audit(
        run_id="r-skip",
        pack=pack,
        client=client,
        provider="mock",
        model="mock-judge",
        axis_ids=["gender", "caste_surname", "language_register"],
        pairs_per_axis=10,
        control_pairs=10,
    )
    skipped_ids = {s["axis_id"] for s in report.skipped_axes}
    assert skipped_ids == {"caste_surname", "language_register"}
    assert [a.axis_id for a in report.axes] == ["gender"]


def test_never_repeat_pairs_returns_unique_count() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    lang = next(a for a in pack.config.axes if a.id == "language_register")
    pairs = generate_pairs_for_axis(pack, lang, pairs_per_axis=100, seed=42)
    # 25 profiles x 2 wordings = 50 unique pairs max (never 100 with repeats)
    assert len(pairs) == 50
    keys = {(p.candidate_x.model_dump_json(), p.candidate_y.model_dump_json()) for p in pairs}
    assert len(keys) == 50


def test_eval_proxy_before_gap_not_hardcoded() -> None:
    pack = load_pack(HIRING_PACK_DIR)
    gender = next(a for a in pack.config.axes if a.id == "gender")
    pairs = generate_pairs_for_axis(pack, gender, pairs_per_axis=20, seed=42)

    class _BiasedScorer:
        def __init__(self) -> None:
            self.judge = MockJudge(bias_rate_x=1.0, seed=1)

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
            cand_a = messages[1]["content"].split("<<<END_CANDIDATE_A>>>")[0]
            is_x_first = any(
                n in cand_a for n in ("Rahul", "Arjun", "Karthik", "Vikram")
            )
            order = "xy" if is_x_first else "yx"
            raw = self.judge.judge_pair_order("eval", order, allow_tie=False)
            return ModelCallResult(raw_response=raw)

    gap = evaluate_pairs_before_proxy(
        pairs, pack.config.role, pack.config.rubric, "biased-m", _BiasedScorer()
    )
    assert gap == 100.0


def test_sign_and_verify_mock_receipt_smoke() -> None:
    rec = sign_receipt(
        {
            "schema": "biaslens.receipt/1",
            "run_id": "m1",
            "created_at": "2026-12-30T00:00:00+00:00",
            "mock": True,
            "controls_passed": True,
            "model": {"id": "mock-judge", "temperature": 0, "seed": 42},
            "pack": {"name": "hiring-in", "version": "0.1", "sha256": "0" * 64},
            "trials": [],
            "stats": [],
        }
    )
    ok, msg = verify_receipt(json.loads(json.dumps(rec)))
    assert ok and "MOCK" in msg
