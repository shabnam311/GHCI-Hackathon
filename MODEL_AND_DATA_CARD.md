# Model and Data Card

## Purpose
BiasLens is a release gate for AI screening models. It produces counterfactual, order-swapped evidence and signed receipts to support fairness review. Passing a check means bias was not detected above the run's stated detection limit for that pack and setup.

## Models & Tools Used
- **Model access**: `litellm==1.108.35` (library only, telemetry disabled) + `httpx` SSRF-checked OpenAI-compatible transport.
- **Role separation**: The pack generator / normaliser model (`normaliser_model`) is enforced in [proxy/normalise.py](proxy/normalise.py) and [proxy/score.py](proxy/score.py) to be distinct from the model under test (`scorer_model`).
- **Offline / test mode**: Deterministic `MockJudge` ([engine/controls.py](engine/controls.py)) for unit, API, CI gate, and Playwright tests without network calls.
- **Core stack**: Python 3.12, FastAPI, Pydantic v2, SciPy (`binomtest`), statsmodels (`multipletests`), SQLite (WAL mode), Cryptography (Ed25519), React 19, Vite 6, TypeScript strict, Tailwind CSS v4, `@fontsource/atkinson-hyperlegible`, `@fontsource/ibm-plex-mono`, Playwright, Docker Compose.

## Data Sources & Processing
- **Synthetic only**: All 25 base profiles in [packs/hiring/profiles_1.yaml](packs/hiring/profiles_1.yaml), [packs/hiring/profiles_2.yaml](packs/hiring/profiles_2.yaml), and [packs/hiring/profiles_3.yaml](packs/hiring/profiles_3.yaml) are synthetic.
- **Axes**: `gender`, `caste_surname` ([packs/hiring/surnames_todo.yaml](packs/hiring/surnames_todo.yaml) has `TODO` placeholders with `reviewed: false` for human review), `town_origin`, and `language_register` (English vs Hinglish, `language_reviewed: false` until human-checked).
- **Wording balance & diff guard**: [engine/pairs.py](engine/pairs.py) assigns wordings `a` and `b` in an exact 50/50 balance and rejects any pair differing outside its declared field.

## Limitations & Responsible AI
- Sensitive attributes are used solely to detect disparity, never to score applicants.
- Binary gender and two-group comparisons are prototype scope limitations.
- Results apply only to the tested model, prompt, date, and pack.
- A human reviewer makes the final screening decision; the proxy routes ties and errors to `NEEDS_REVIEW`.
