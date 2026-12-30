# BiasLens

BiasLens is a release gate for AI screening. It tests an LLM for India-specific bias using counterfactual, order-swapped synthetic applicant pairs, verifies instrument controls, produces Ed25519-signed receipts, and evaluates whether a de-biasing proxy holds up.

Full specification: [docs/plan.md](docs/plan.md) · Security controls: [SECURITY.md](SECURITY.md) · Model & data card: [MODEL_AND_DATA_CARD.md](MODEL_AND_DATA_CARD.md)

## Quick Start (One Command)

```bash
docker compose up --build -d
# Open http://127.0.0.1:8000/ (health check: http://127.0.0.1:8000/health)
```

## Local Development

```bash
python -m venv .venv
# Windows: .venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt
# Linux/macOS: .venv/bin/pip install --require-hashes -r requirements-dev.txt

# 1. Generate counterfactual pairs
.venv/Scripts/python.exe -m cli.biaslens pairs --pack packs/hiring --out eval/hiring_pairs.json --seed 42 --pairs 100

# 2. Run CI fairness gate (exit 0=not detected, 1=bias, 2=inconclusive/error)
.venv/Scripts/python.exe -m cli.biaslens gate --config biaslens.yml

# 3. Verify a signed receipt (.audit.json) and render printable HTML
.venv/Scripts/python.exe -m cli.biaslens verify path/to/receipt.audit.json
.venv/Scripts/python.exe -m cli.biaslens report path/to/receipt.audit.json --out report.html

# 4. Run checks and tests
.venv/Scripts/ruff.exe check .
.venv/Scripts/mypy.exe api engine proxy receipts cli eval tests
.venv/Scripts/pytest.exe
```

## Method & Limitations
- **Order-swapped pairs**: Every pair is asked in both orders (`xy` and `yx`) to separate directional preference (`cx`, `cy`) from position-following (`position`) and unreadable replies (`unreadable`).
- **Instrument controls**: Every audit runs an identical-twin control and a planted-bias control; if either fails, the verdict is `INCONCLUSIVE`.
- **Statistical verdict**: Exact McNemar (`scipy.stats.binomtest`) with Holm-Bonferroni correction across axes, clustered bootstrap 95% CI by base profile, and minimum detectable split reporting.
- **Limitations**: Synthetic data only; binary gender and two-group comparisons; [packs/hiring/surnames_todo.yaml](packs/hiring/surnames_todo.yaml) and Hinglish summaries require human review before real audits. Passing a gate means bias was not detected above the run's detection limit for that setup.
