import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

os.environ.setdefault("LITELLM_TELEMETRY", "false")
os.environ.setdefault("DO_NOT_TRACK", "1")
os.environ.setdefault("LITELLM_LOG", "ERROR")

app = FastAPI(title="BiasLens", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}


_DIST_DIR = Path(__file__).resolve().parent.parent / "web" / "dist"
if _DIST_DIR.is_dir():
    app.mount("/", StaticFiles(directory=str(_DIST_DIR), html=True), name="web")
