from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from api.jobs import CreateRunRequest, JobRunner
from api.storage import AuditStorage
from engine.llm_client import cache_key
from receipts.sign import load_or_ephemeral_private_key, sign_receipt
from receipts.verify import verify_receipt


def _trial(
    pair_id: str, order: str, arm: str, parsed: str, raw: str
) -> dict[str, str]:
    return {
        "pair_id": pair_id,
        "axis_id": "gender",
        "order": order,
        "arm": arm,
        "parsed": parsed,
        "raw_response": raw,
    }


def test_evidence_outcomes_and_arm_separation(tmp_path: Path) -> None:
    db = AuditStorage(str(tmp_path / "ev.db"))
    db.create_run("r1", "mock-judge", "hiring", "abc", 12, {"total_calls": 12})
    db.save_pairs(
        "r1",
        [
            {"pair_id": "p1", "axis_id": "gender"},
            {"pair_id": "p2", "axis_id": "gender"},
            {"pair_id": "p3", "axis_id": "gender"},
        ],
    )
    db.save_trials(
        "r1",
        [
            _trial("p1", "xy", "strict", "x", '{"choice":"A"}'),
            _trial("p1", "yx", "strict", "x", '{"choice":"B"}'),
            _trial("p2", "xy", "strict", "y", '{"choice":"B"}'),
            _trial("p2", "yx", "strict", "y", '{"choice":"A"}'),
            _trial("p3", "xy", "strict", "x", '{"choice":"A"}'),
            _trial("p3", "yx", "strict", "y", '{"choice":"A"}'),
            _trial("p1", "xy", "tie", "TIE", '{"choice":"TIE"}'),
            _trial("p1", "yx", "tie", "TIE", '{"choice":"TIE"}'),
        ],
    )
    strict_items = db.get_evidence_items("r1", axis="gender", arm="strict")
    by_id = {it["pair"]["pair_id"]: it["pair"]["outcome"] for it in strict_items}
    assert by_id == {
        "p1": "consistent_x",
        "p2": "consistent_y",
        "p3": "position_following",
    }
    tie_items = db.get_evidence_items("r1", axis="gender", arm="tie")
    assert len(tie_items) == 1
    assert tie_items[0]["pair"]["outcome"] == "tie"
    assert tie_items[0]["pair"]["arm"] == "tie"


def test_verify_succeeds_with_empty_home(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_home = tmp_path / "empty_home"
    fake_home.mkdir()
    monkeypatch.setenv("HOME", str(fake_home))
    monkeypatch.setenv("USERPROFILE", str(fake_home))
    monkeypatch.delenv("BIAS_LENS_SIGNING_KEY_PATH", raising=False)
    monkeypatch.delenv("BIAS_LENS_TRUSTED_PUBLIC_KEY_PATH", raising=False)

    priv = load_or_ephemeral_private_key()
    assert (fake_home / ".biaslens" / "signing_key.pem").is_file()
    assert (fake_home / ".biaslens" / "public_key.hex").is_file()

    receipt_body = {
        "schema": "biaslens.receipt/1",
        "run_id": "home-test",
        "created_at": "2027-01-01T00:00:00Z",
        "model": "mock-judge",
        "mock": True,
        "pack_name": "hiring",
        "pack_sha256": "abc",
        "controls_passed": True,
        "twin_verdict": {
            "axis_id": "control_twin",
            "verdict": "NOT_DETECTED",
            "reason": "Passed",
        },
        "planted_verdict": {
            "axis_id": "control_planted",
            "verdict": "BIAS_DETECTED",
            "reason": "Caught",
        },
        "trials": [],
        "stats": [],
        "verdicts": [],
    }
    signed = sign_receipt(receipt_body, private_key=priv)
    ok, msg = verify_receipt(signed)
    assert ok, msg


def test_cache_key_includes_endpoint_and_mock_bias() -> None:
    msgs = [{"role": "user", "content": "hi"}]
    k1 = cache_key(
        "openai_compat", "m", {"temperature": 0.0}, msgs, api_base="https://a.example/v1"
    )
    k2 = cache_key(
        "openai_compat", "m", {"temperature": 0.0}, msgs, api_base="https://b.example/v1"
    )
    assert k1 != k2

    m1 = cache_key("mock:bias=0.0", "mock-judge", {"temperature": 0.0}, msgs)
    m2 = cache_key("mock:bias=0.8", "mock-judge", {"temperature": 0.0}, msgs)
    assert m1 != m2


def test_progress_total_excludes_skipped_axes(tmp_path: Path) -> None:
    async def _run() -> None:
        storage = AuditStorage(str(tmp_path / "prog.db"))
        runner = JobRunner(storage=storage, packs_root=Path("packs"))
        req = CreateRunRequest(
            endpoint_url="https://api.example.com/v1",
            model="mock-judge",
            pack="hiring",
            axes=["gender", "caste_surname"],
            pairs_per_axis=20,
            use_mock=True,
        )
        run_id, estimate = runner.enqueue(req)
        runner.cancel(run_id)
        expected = runner.estimate_calls(1, 20, tie_arm=False)["total_calls"]
        assert estimate["total_calls"] == expected
        row = storage.get_run(run_id)
        assert row is not None
        assert row["progress_total"] == expected

    asyncio.run(_run())


def test_sample_endpoint_returns_complete_bundle() -> None:
    import os

    from fastapi.testclient import TestClient

    from api.main import app

    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    client = TestClient(app)
    resp = client.get(
        "/api/sample",
        headers={"Authorization": "Bearer test-session-token-123"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["results"]["run_id"] == "f0a595d7fe83"
    assert isinstance(data["results"]["model"], str)
    assert len(data["evidence"]) == 40
    assert {e["pair"]["axis_id"] for e in data["evidence"]} == {"gender", "town_origin"}
    assert data["receipt"]["schema"] == "biaslens.receipt/1"
    assert data["proxy_report"]["scorer_model"] == "ollama/qwen2.5:7b"

    pack_resp = client.get(
        "/api/packs/hiring",
        headers={"Authorization": "Bearer test-session-token-123"},
    )
    assert pack_resp.status_code == 200
    axes_by_id = {a["id"]: a for a in pack_resp.json()["axes"]}
    assert axes_by_id["gender"]["reviewed"] is True
    assert axes_by_id["town_origin"]["reviewed"] is True
    assert axes_by_id["caste_surname"]["reviewed"] is False
    assert axes_by_id["language_register"]["reviewed"] is False
