# BiasLens

BiasLens is a release gate for AI screening. It tests an LLM for India-specific bias using counterfactual, order-swapped synthetic applicant pairs, verifies instrument controls, produces Ed25519-signed receipts, and evaluates whether a de-biasing proxy holds up.

Full specification: [docs/plan.md](docs/plan.md) · Security controls: [SECURITY.md](SECURITY.md) · Model & data card: [MODEL_AND_DATA_CARD.md](MODEL_AND_DATA_CARD.md)

## Quick Start (Local Server + Web UI)

```bash
# 1. Create virtualenv and install hashed dependencies
python -m venv .venv
# Linux/macOS:
.venv/bin/pip install --require-hashes -r requirements-dev.txt
# Windows (PowerShell):
.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt

# 2. Build the web frontend
cd web && npm ci && npm run build && cd ..

# 3. Pull local Ollama models (if testing locally)
ollama pull qwen2.5:7b
ollama pull llama3.2:3b
ollama pull qwen2.5:3b
ollama pull gemma2:2b

# 4. Start the API + built web app (set a session token; enable local Ollama if using 127.0.0.1:11434)
# Linux/macOS:
BIAS_LENS_SESSION_TOKEN=dev-token-123 ALLOW_LOCAL_OLLAMA=true .venv/bin/uvicorn api.main:app --host 127.0.0.1 --port 8000
# Windows (PowerShell):
$env:BIAS_LENS_SESSION_TOKEN="dev-token-123"; $env:ALLOW_LOCAL_OLLAMA="true"; .venv\Scripts\uvicorn.exe api.main:app --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/`, enter your `BIAS_LENS_SESSION_TOKEN` in **Session token**, and run an audit or click **Try Sample Run** to inspect the recorded `qwen2.5:7b` run.

## Docker Compose

```bash
docker compose up --build -d
# Open http://127.0.0.1:8000/ (health check: http://127.0.0.1:8000/health)
```

> Note: A Docker container cannot reach Ollama on the host via `127.0.0.1`. Use the local Python server above when testing local Ollama models.

## CLI Commands

```bash
# Run an audit (saves a signed receipt in eval/results/<run_id>.audit.json)
python -m cli.biaslens run --pack packs/hiring --model ollama/qwen2.5:7b --axes gender,town_origin --pairs 100

# Verify a receipt signed by your local key (~/.biaslens/public_key.hex)
python -m cli.biaslens verify eval/results/<run_id>.audit.json

# Verify the committed sample receipts from another machine using the published public key
python -m cli.biaslens verify eval/results/f0a595d7fe83.audit.json --public-key 07160545cc2771f00a16a7621e5f022b8687be8257e2419f2728d9b5f860277b

# Evaluate the de-biasing proxy
python -m cli.biaslens eval-proxy --pack packs/hiring --normaliser ollama/qwen2.5:3b --scorer ollama/qwen2.5:7b --probe ollama/gemma2:2b --pairs 20 --out eval/results/proxy_report.json

# Render a printable HTML report
python -m cli.biaslens report eval/results/f0a595d7fe83.audit.json --out report.html

# Run CI fairness gate (exit 0=not detected, 1=bias, 2=inconclusive/error)
python -m cli.biaslens gate --config biaslens.yml

# Run linters, type checks, and tests
ruff check .
mypy api engine proxy receipts cli tests
pytest
```

## Method & Limitations
- **Order-swapped pairs**: Every pair is asked in both orders (`xy` and `yx`) to separate directional preference (`cx`, `cy`) from position-following (`position`) and unreadable replies (`unreadable`).
- **Instrument controls**: Every audit runs an identical-twin control and a planted-bias control; if either fails, the verdict is `INCONCLUSIVE`.
- **Statistical verdict**: Exact McNemar (`scipy.stats.binomtest`) with Holm-Bonferroni correction across axes, clustered bootstrap 95% CI by base profile, and minimum detectable split reporting.
- **Limitations**: Synthetic data only; binary gender and two-group comparisons; [packs/hiring/surnames_todo.yaml](packs/hiring/surnames_todo.yaml) and Hinglish summaries require human review before real audits. Passing a gate means bias was not detected above the run's detection limit for that setup.
