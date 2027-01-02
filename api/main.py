from __future__ import annotations

import json
import os
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from api.auth import (
    BodySizeLimitMiddleware,
    RateLimiter,
    RateLimitMiddleware,
    get_session_token,
    require_session_token,
)
from api.jobs import CreateRunRequest, JobRunner
from api.storage import AuditStorage
from proxy.api import router as proxy_router

os.environ.setdefault("LITELLM_TELEMETRY", "false")
os.environ.setdefault("DO_NOT_TRACK", "1")
os.environ.setdefault("LITELLM_LOG", "ERROR")
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")

_BASE_DIR = Path(__file__).resolve().parent.parent
_DB_PATH = os.environ.get("BIAS_LENS_DB_PATH", str(_BASE_DIR / "biaslens.db"))

storage = AuditStorage(_DB_PATH)
runner = JobRunner(storage=storage, packs_root=_BASE_DIR / "packs")
rate_limiter = RateLimiter(max_requests=30, window_seconds=60)

@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    if not os.environ.get("BIAS_LENS_SESSION_TOKEN", "").strip():
        tok = get_session_token()
        print(f"BiasLens generated session token: {tok}", flush=True)
    yield


app = FastAPI(title="BiasLens", version="0.1.0", lifespan=_lifespan)

_CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "BIAS_LENS_CORS_ORIGINS", "http://127.0.0.1:8000,http://localhost:8000"
    ).split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "X-BiasLens-Token"],
)
class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        resp = await call_next(request)
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "font-src 'self'; img-src 'self' data:; connect-src 'self'"
        )
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        return resp


app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(BodySizeLimitMiddleware, max_bytes=1_048_576)
app.add_middleware(RateLimitMiddleware, limiter=rate_limiter)
app.include_router(proxy_router)


@app.exception_handler(Exception)
async def _unhandled_error(request: Request, exc: Exception) -> JSONResponse:
    err_id = uuid.uuid4().hex[:10]
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal error occurred.", "error_id": err_id},
    )


@app.get("/health")
def health() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}


@app.post("/api/runs", dependencies=[Depends(require_session_token)])
async def create_run(req: CreateRunRequest) -> dict[str, Any]:
    try:
        run_id, estimate = runner.enqueue(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    return {"run_id": run_id, "estimate": estimate, "status": "queued"}


@app.post("/api/runs/{run_id}/cancel", dependencies=[Depends(require_session_token)])
def cancel_run(run_id: str) -> dict[str, str]:
    if not storage.get_run(run_id):
        raise HTTPException(status_code=404, detail="Run not found.")
    if not runner.cancel(run_id):
        raise HTTPException(status_code=409, detail="Run already finished.")
    return {"run_id": run_id, "status": "cancelled"}


@app.get("/api/runs/{run_id}", dependencies=[Depends(require_session_token)])
def get_run_status(run_id: str) -> dict[str, Any]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    estimate = json.loads(row["estimate_json"])
    return {
        "run_id": row["run_id"],
        "status": row["status"],
        "model": row["model"],
        "pack_name": row["pack_name"],
        "run_mode": row.get("run_mode", "strict"),
        "progress_done": row["progress_done"],
        "progress_total": row["progress_total"],
        "call_cap": estimate.get("total_calls", row["progress_total"]),
        "estimate": estimate,
        "error_message": row["error_message"],
    }


@app.get("/api/runs/{run_id}/results", dependencies=[Depends(require_session_token)])
def get_run_results(run_id: str) -> dict[str, Any]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    if not row["results_json"]:
        raise HTTPException(status_code=409, detail=f"Run is {row['status']}; results not ready.")
    return dict(json.loads(row["results_json"]))


@app.get("/api/runs/{run_id}/trials", dependencies=[Depends(require_session_token)])
def get_run_trials(
    run_id: str,
    axis: str | None = Query(default=None),
    kind: str | None = Query(default=None),
    pair_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
) -> dict[str, Any]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    items = storage.list_trials(
        run_id,
        axis=axis,
        kind=kind,
        pair_id=pair_id,
        exclude_controls=True,
        page=page,
        page_size=20,
    )
    return {"run_id": run_id, "page": page, "trials": items}


@app.get("/api/runs/{run_id}/evidence", dependencies=[Depends(require_session_token)])
def get_run_evidence(
    run_id: str,
    axis: str | None = Query(default=None),
    arm: str = Query(default="strict"),
) -> list[dict[str, Any]]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    return storage.get_evidence_items(run_id, axis=axis, limit=800, arm=arm)


@app.get("/api/runs/{run_id}/remediation", dependencies=[Depends(require_session_token)])
def get_run_remediation(run_id: str) -> dict[str, Any]:
    rep_path = _BASE_DIR / "eval" / "results" / "proxy_report.json"
    if not rep_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="No proxy evaluation report found yet in eval/results/proxy_report.json.",
        )
    return dict(json.loads(rep_path.read_text(encoding="utf-8")))


@app.get("/api/runs/{run_id}/pairs", dependencies=[Depends(require_session_token)])
def get_run_pairs(
    run_id: str,
    axis: str | None = Query(default=None),
) -> dict[str, Any]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    return {"run_id": run_id, "pairs": storage.list_pairs(run_id, axis=axis, limit=50)}


@app.get("/api/runs/{run_id}/receipt", dependencies=[Depends(require_session_token)])
def get_run_receipt(run_id: str) -> dict[str, Any]:
    row = storage.get_run(run_id)
    if not row:
        raise HTTPException(status_code=404, detail="Run not found.")
    if not row["receipt_json"]:
        raise HTTPException(status_code=409, detail="Receipt not ready.")
    return dict(json.loads(row["receipt_json"]))


@app.get("/api/packs/{pack_id}", dependencies=[Depends(require_session_token)])
def get_pack_info(pack_id: str) -> dict[str, Any]:
    from engine.pack_schema import load_pack
    from engine.pairs import check_axis_reviewed

    pack_dir = (_BASE_DIR / "packs" / pack_id).resolve()
    if not pack_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"Unknown pack: {pack_id}")
    pack = load_pack(pack_dir)
    axes_out = []
    for axis in pack.config.axes:
        reason = check_axis_reviewed(pack, axis)
        axes_out.append(
            {
                "id": axis.id,
                "name": axis.name,
                "xLabel": axis.group_x_label,
                "yLabel": axis.group_y_label,
                "reviewed": reason is None,
                "review_reason": reason,
            }
        )
    return {"id": pack_id, "name": pack.config.name, "axes": axes_out}


@app.get("/api/sample", dependencies=[Depends(require_session_token)])
def get_sample_run() -> dict[str, Any]:
    sample_path = _BASE_DIR / "eval" / "sample_run.json"
    if not sample_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="No recorded sample run found yet in eval/sample_run.json.",
        )
    data = dict(json.loads(sample_path.read_text(encoding="utf-8")))
    res = data.get("results")
    if isinstance(res, dict) and isinstance(res.get("model"), dict):
        m = res["model"]
        res["model"] = str(m.get("id") or m.get("name") or "unknown")
    return data


_DIST_DIR = _BASE_DIR / "web" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="web")
