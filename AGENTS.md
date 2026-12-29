# BiasLens project rules

## Product
BiasLens is a release gate for AI screening. It tests an LLM for bias with counterfactual,
order-swapped pairs, shows signed evidence, and checks whether a proxy fix really works.
Full spec: docs/plan.md. Visual reference: docs/ui-reference.html.

## Stack (do not add to it without asking)
- Python 3.12, FastAPI, Pydantic v2, LiteLLM (library only, never its proxy server)
- SciPy, statsmodels, SQLite in WAL mode
- React, Vite, TypeScript strict, Tailwind, a few shadcn/ui primitives
- Charts are hand-written SVG
- pytest, Playwright, GitHub Actions, Docker Compose
- Models: Ollama locally, plus one free-tier hosted API

## Never
- Invent results, metrics, benchmarks or testimonials. No placeholder numbers in the real app.
- Add chatbots, AI assistant panels, login/signup, billing, vector DBs or agent frameworks.
- Log, store or return an API key.
- Catch an exception and continue silently. Fail closed.
- Weaken or delete a test to make it pass.
- Use emoji, sparkle icons, purple gradients, glass effects or a 0-100 fairness score.
- Write "certified fair", "unbiased" or "compliant" in UI or docs.

## Always
- Show a plan and wait for approval before editing.
- Write tests with the code. Tests make no real network calls.
- Validate every input and every model output with Pydantic.
- Keep files under 250 lines and functions focused.
- Synthetic applicant data only.
- At the end of a task report: what changed, test output, what is not done, open risks.
