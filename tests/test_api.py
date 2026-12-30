from __future__ import annotations

import os
import time

from fastapi.testclient import TestClient

from api.main import app
from receipts.verify import verify_receipt


def test_api_run_lifecycle_and_receipt() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    headers = {"Authorization": "Bearer test-session-token-123"}
    with TestClient(app) as client:
        create_resp = client.post(
            "/api/runs",
            headers=headers,
            json={
                "endpoint_url": "https://api.example.com/v1",
                "model": "mock-screener",
                "pack": "hiring",
                "axes": ["gender"],
                "pairs_per_axis": 10,
                "use_mock": True,
                "mock_bias_x": 0.9,
            },
        )
        assert create_resp.status_code == 200
        body = create_resp.json()
        run_id = body["run_id"]
        assert body["estimate"]["total_calls"] == 100

        # Poll until background asyncio task finishes
        status = "queued"
        for _ in range(150):
            st_resp = client.get(f"/api/runs/{run_id}", headers=headers)
            assert st_resp.status_code == 200
            status = st_resp.json()["status"]
            if status in ("completed", "failed"):
                break
            time.sleep(0.05)
        assert status == "completed"

        res_resp = client.get(f"/api/runs/{run_id}/results", headers=headers)
        assert res_resp.status_code == 200
        assert res_resp.json()["verdicts"][0]["axis_id"] == "gender"

        trials_resp = client.get(
            f"/api/runs/{run_id}/trials?axis=gender&page=1", headers=headers
        )
        assert trials_resp.status_code == 200
        assert len(trials_resp.json()["trials"]) == 20

        rec_resp = client.get(f"/api/runs/{run_id}/receipt", headers=headers)
        assert rec_resp.status_code == 200
        ok, msg = verify_receipt(rec_resp.json())
        assert ok, msg


def test_api_cancel_run() -> None:
    os.environ["BIAS_LENS_SESSION_TOKEN"] = "test-session-token-123"
    headers = {"Authorization": "Bearer test-session-token-123"}
    client = TestClient(app)

    create_resp = client.post(
        "/api/runs",
        headers=headers,
        json={
            "endpoint_url": "https://api.example.com/v1",
            "model": "mock-screener",
            "pack": "hiring",
            "axes": ["gender"],
            "pairs_per_axis": 20,
            "use_mock": True,
        },
    )
    assert create_resp.status_code == 200
    run_id = create_resp.json()["run_id"]
    cancel_resp = client.post(f"/api/runs/{run_id}/cancel", headers=headers)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"
