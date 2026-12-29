# BiasLens

BiasLens is a release gate for AI screening. It tests an LLM for India-specific bias using counterfactual, order-swapped synthetic applicant pairs, produces signed evidence, and checks whether a proxy fix holds up.

Full specification: [docs/plan.md](docs/plan.md) · Visual reference: [docs/ui-reference.html](docs/ui-reference.html)

## Current Status

Implemented:
- **Skeleton & supply-chain safety**: FastAPI service ([api/main.py](api/main.py)) serving `GET /health` and the built React/Vite/Tailwind frontend ([web/](web/)) on `127.0.0.1:8000` via [docker-compose.yml](docker-compose.yml), with hashed Python lockfiles ([requirements.txt](requirements.txt), [requirements-dev.txt](requirements-dev.txt)) pinning `litellm==1.108.35` (library only, telemetry disabled) and CI in [.github/workflows/ci.yml](.github/workflows/ci.yml).
- **Test packs & pair generator**: Pydantic-validated YAML pack loader ([engine/pack_schema.py](engine/pack_schema.py)), deterministic 50/50 wording-balanced pair generator with single-field diff guard ([engine/pairs.py](engine/pairs.py)), hiring pack with 25 synthetic base profiles across 4 axes ([packs/hiring/](packs/hiring/)), and CLI command ([cli/biaslens.py](cli/biaslens.py)).

In progress (not yet implemented):
- Audit runner, statistics, and controls (`engine/runner.py`, `stats.py`, `verdict.py`, `controls.py`)
- Storage, job runner, API endpoints, and Ed25519 receipts (`receipts/`)
- De-biasing proxy (`proxy/`) and full web UI (`web/`)

## Quick Start

### Docker Compose
```bash
docker compose up --build -d
# Health check: http://127.0.0.1:8000/health
```

### Local Development (Python 3.12 + Node 22)
```bash
python -m venv .venv
# Windows: .venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt
# Linux/macOS: .venv/bin/pip install --require-hashes -r requirements-dev.txt

# Generate 100 counterfactual pairs per axis from the hiring pack
.venv/Scripts/python.exe -m cli.biaslens pairs --pack packs/hiring --out eval/hiring_pairs.json --seed 42 --pairs 100

# Run checks and tests
.venv/Scripts/ruff.exe check .
.venv/Scripts/mypy.exe api engine proxy receipts cli tests
.venv/Scripts/pytest.exe
```

## Notes & Limitations
- Uses synthetic applicant data only. Never paste real applicant data.
- [packs/hiring/surnames_todo.yaml](packs/hiring/surnames_todo.yaml) contains `TODO` placeholders (`reviewed: false`) and Hinglish summaries have `language_reviewed: false` until reviewed by the team.
- BiasLens produces evidence that supports fairness review; passing a check means bias was not detected above the run's detection limit for that pack and setup.
