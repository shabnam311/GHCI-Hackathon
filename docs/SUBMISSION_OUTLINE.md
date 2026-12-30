# BiasLens Round 2 Submission Outline

> Note: Per Prompt 9, every number must cite an actual receipt in `eval/results/`. Where live LLM runs have not yet been executed and saved to `eval/results/`, this outline explicitly marks `MISSING`.

## 1. 10-Slide Outline (Plan §10)

1. **Title & One-Liner**: BiasLens — a release gate for AI screening (tests an LLM with counterfactual, order-swapped pairs, verifies instrument controls, signs Ed25519 receipts, and checks whether a proxy fix holds up). Team: `MISSING`.
2. **Problem**: A single hiring screening example where changing only a surname, town of origin, gender, or English/Hinglish register changes the model's choice (`eval/screenshots/evidence-1280.png`).
3. **Why Current Audits Mislead**: Position-following bias, forced-choice artifacts (strict vs tie-allowed arm), single 0–100 fairness scores hiding group harm, and English-only benchmarks.
4. **Solution (User Journey)**: Connect endpoint -> pick domain -> run audit -> read verdict -> inspect evidence -> check proxy -> download & verify receipt -> add CI gate (`eval/screenshots/verdict-1280.png`, `eval/screenshots/receipt-1280.png`).
5. **Method**: 25 synthetic base profiles × 2 wordings (50/50 balanced), single-field diff guard, order-swapped `xy`/`yx` classification (`cx`, `cy`, `position`, `tie`, `unreadable`), identical-twin & planted-bias controls, exact McNemar + Holm correction + clustered bootstrap CI, 3 honest verdicts (`BIAS_DETECTED`, `NOT_DETECTED` with detectable limit, `INCONCLUSIVE`).
6. **Architecture, Stack & GenAI Models**: React + Vite + TypeScript + Tailwind -> FastAPI + asyncio job runner + SQLite WAL -> LiteLLM (`1.108.35`, library only, telemetry disabled) + SSRF-checked `httpx` transport -> SciPy / statsmodels -> Ed25519 receipts (`README.md`, `MODEL_AND_DATA_CARD.md`). Models tested: `MISSING` (live Ollama / hosted run receipts not yet generated in `eval/results/`).
7. **Real Results (Including Not Detected)**: `MISSING` (no live model `.audit.json` receipt in `eval/results/` yet).
8. **Proxy Evaluation**: PII gate -> separate normaliser model -> strict `NormalizedCard` -> separate rubric scorer -> code comparison (`NEEDS_REVIEW` on tie/error). Before/after gap, hidden-clue gap, leakage probe accuracy, gold-set accuracy, review rate: `MISSING` (live proxy report not yet generated in `eval/results/`).
9. **Security, Privacy & Responsible AI**: 10 controls mapped to tests in `SECURITY.md` (SSRF IP blocking, memory-only API keys, hashed lockfiles, pinned GitHub Actions SHAs, PII gate, CSP + text-only rendering, Ed25519 receipts). Limitations: synthetic data only, binary gender/two-group scope, human makes final decision.
10. **Scale, Users & Policy Context**: Prototype (single container, SQLite) -> Pilot (Postgres, Redis) -> Product (drift alerts, SSO). Context: RBI FREE-AI (Aug 2025) recommends risk-based audits; BiasLens produces evidence to support fairness review.

## 2. 4-Minute Video Script (Plan §11)

- **0:00–0:25 (Hook)**: Open `Evidence` (`eval/screenshots/evidence-1280.png`) showing two equal applicants differing only in one highlighted field; click **Swap order** to show whether the choice follows the person or the position. (If live run shows no bias, label and show the planted-bias control.)
- **0:25–1:10 (New Audit)**: On `New audit`, select endpoint, domain (`Hiring shortlist`), axes, and show the live call/token/time estimate before clicking **Run audit**.
- **1:10–2:10 (Verdict & Evidence)**: On `Verdict`, show the release decision banner, control checks passing, plain-language sentence per axis, detectable limit, and collapsed technical detail; switch to `Evidence` to show real replies.
- **2:10–3:00 (Check the Fix)**: Open `Check the fix` (`MISSING` live proxy report) showing before/after gap, hidden-clue gap, leakage probe accuracy, gold accuracy, and human review rate.
- **3:00–3:30 (Receipt & CI Gate)**: On `Receipt`, download `.audit.json`, edit one answer, run `biaslens verify` in terminal to show verification failure; show `.github/workflows/fairness-gate.yml` blocking biased output with exit code `1`.
- **3:30–4:00 (Limits & Next Steps)**: State synthetic-data scope, human review of `surnames_todo.yaml` and Hinglish pairs, and pilot scaling path.

## 3. Round 2 Required Items Coverage

- **Features**: Counterfactual audit, controls, 3 verdicts, evidence viewer, proxy `/v1/screen`, signed receipts, CI gate (`README.md`).
- **Stack & Architecture**: FastAPI, Pydantic v2, LiteLLM `1.108.35`, SciPy/statsmodels, SQLite WAL, React/Vite/TS/Tailwind, Docker Compose (`docs/plan.md` §4, `Dockerfile`).
- **GenAI Models**: Separate normaliser vs model-under-test enforced in `proxy/normalise.py` & `proxy/score.py`; `MockJudge` for offline tests; live model IDs `MISSING` until run.
- **Data & Processing**: 25 synthetic base profiles × 2 wordings, 50/50 balance, diff guard (`packs/hiring/`, `engine/pairs.py`).
- **Security, Privacy & Responsible AI**: `SECURITY.md`, `MODEL_AND_DATA_CARD.md`, `tests/test_security.py`, `tests/test_proxy.py`.
- **Scalability**: `docs/plan.md` §8 (Prototype -> Pilot -> Product).
