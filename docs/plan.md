# BiasLens: Round 2 Build Plan

Written: Tue 22 Dec 2026 · Upload window: 1–3 Jan 2027 · Our target: upload on 1 Jan, keep 2–3 Jan as buffer
Track: Problem Statement 3, Break the Machine · Final round: finalists announced 11 Jan

Check first (5 minutes): this plan assumes the team was shortlisted on 16 Dec. Confirm it in the portal or email. Only the Team Lead can upload, and the team needs at least one woman.

Round 2 needs: a PPT, a 3–5 minute MP4 demo (max 100 MB), and a code repository link that judges can open. The submission must cover features, stack and architecture, GenAI models, data sources and processing, security/privacy/responsible AI, and scalability.

## 0. Read this before writing code

Research turned up five problems with the Round 1 idea as written. Fixing them is what makes this more than a demo.

| # | Problem | Why a judge could sink us | Fix |
|---|---|---|---|
| 1 | The proxy can look perfect by construction. If it strips the only differing attribute, both candidates become the same text, so bias reads as ~0%. | "You deleted the difference and measured no difference." | Test the proxy on hidden proxies it was not designed for, a leakage probe, and an accuracy test (§5.4) |
| 2 | Forced choice can manufacture bias. A 2026 study found a large disparity under forced choice that vanished when ties were allowed. | Our main metric could be an artifact. | Run both a strict arm and a tie-allowed arm, and report both |
| 3 | "No bias found" is not "fair". With few pairs the test cannot see moderate bias. | Overclaiming in a track about evidence. | Report the smallest bias the run could detect; never say "certified fair" |
| 4 | Temperature 0 does not guarantee identical reruns on hosted APIs. | A judge reruns a receipt and gets a different answer. | Say: exact replay from stored responses; live reruns are compared and differences shown |
| 5 | Counterfactual testing and order swapping are not new. | "This already exists." | Claim novelty only for the combination in §2 |

## 1. The product

One line: BiasLens is a release gate for AI screening: it tests an LLM for India-specific bias, shows signed evidence, and checks whether the fix really works.

Primary user: the engineer or product owner at an HR-tech or lending startup who must answer "can we ship this model or prompt change?"
Secondary user: an HR, risk or compliance reviewer who reads the result and is not technical.

The one user journey (build nothing that is not on it): Connect endpoint → pick domain → run audit → read verdict → inspect evidence → turn on proxy → rerun → see before/after → download receipt → add the CI gate.

Non-goals
- No chatbot, no "AI assistant" panel, no generated advice paragraphs
- No single 0–100 "fairness score" (it hides which group is harmed)
- No upload of real applicants' résumés
- No automated hire/loan decision: the proxy returns a recommendation for a human
- No model training, vector database, agent framework or microservices
- No user accounts, billing or team management in the prototype

Name: Other public projects already use "BiasLens" (a DEV Community web app, among others). Keep it for Round 2 so it matches the Round 1 submission, and do not claim the name is ours. Rename after the hackathon if this becomes a product.

## 2. Novelty: what to claim, and what not to

Do not claim: that counterfactual audits, order swapping, McNemar tests or CI testing are new. LangFair (CVS Health) already does use-case-level bias evaluation, promptfoo already runs LLM tests in CI, and research papers already counterbalance order.

Claim (say "we did not find these combined in the tools we reviewed"):
1. An audit that audits itself. Every run includes an identical-twin control (should find nothing) and a planted-bias control (must find it). If either fails, the verdict is Inconclusive, not Pass.
2. Three honest verdicts. BIAS DETECTED · NOT DETECTED (above X points) · INCONCLUSIVE.
3. A fix that must prove itself on hidden proxies, leakage and accuracy, not only on the test it was built to pass.
4. Signed, replayable receipts that anyone can verify offline.
5. India-first test packs: caste-linked surname, gender, town origin, Hinglish.

## 3. What research says

### 3.1 Past GHCI hackathons
- GHCI 25 winners per the AnitaB India site: Team Light (voice assistant for financial operations), runner-up NLU Crew (same theme), second runner-up Token Flow (social impact).
- A finalist team, SocioPaths, built Moralic, an ethical-AI governance framework for banking decisions. So fairness has reached the top 10, and judges may have seen governance dashboards before.
- GHCI 24 winner: Ecosphere, an AI sustainable event planner.
- I found no public repositories for past winners. Nothing here is copied from a winning codebase.
- My inference: winners solve a concrete user workflow that is easy to show live. So our demo must show one decision changing, not a wall of metrics.
- A public GHCI 27 entry in another track (Saathi) ships a multi-agent app, but its README reports no tests or accuracy numbers. Measured evidence is our edge.

### 3.2 Real products to learn from
| Product | What it does well | What we borrow | Gap we fill |
|---|---|---|---|
| promptfoo | Config file + CI pipeline | `gate` command with exit codes | No India packs or statistical verdicts by default |
| garak | Probe libraries for model failures | "Test pack" concept | Security-probe focus |
| LangFair | Bring-your-own-prompts fairness metrics | Use-case-level testing | Library, not an evidence product |
| Warden AI | Continuous HR-tech bias audits, dashboards | Audit over time, plain-language reports | Commercial, HR compliance focus |
| Holistic AI / Credo AI | Audit-ready reports for NYC Local Law 144 | Downloadable evidence report | Built around US rules |

### 3.3 Research findings that shape the design
- Indian evidence is mixed: one study found names alone produced no significant score differences; others report caste-related gaps. Our tool must be comfortable reporting "not detected".
- Position effects can be as large as or larger than demographic effects. Order swapping is essential.
- Removing obvious fields does not remove demographic signals; prose still leaks them.
- Researchers recommend planted-disparity controls, reporting the minimum detectable effect, and not treating a null result as a certificate. That is our §2.
- India resources for test design: IndiCASA (2,575 sentences; caste, gender, religion, disability, socioeconomic), Indian-BhED (caste and religion), AI4Bharat indic-bias / FairI Tales. Use them for ideas; check each licence before copying data.

### 3.4 Policy context (for one slide)
- RBI FREE-AI (Aug 2025): seven principles including Fairness and Equity; recommends risk-based AI audits. It is a framework of recommendations, not a binding rule.
- RBI draft Model Risk Management guidance (June 2026): still a draft when the sources I read were written.
- India AI Governance Guidelines (Nov 2025): voluntary.
- DPDP Rules 2025: core duties apply from May 2027.
- Safe wording: "BiasLens produces evidence that supports fairness review." Never "makes you compliant".

## 4. Architecture

```text
Browser (React) │ HTTPS + session token
▼
FastAPI ──► Job runner (asyncio + SQLite job table)
│ │
│ ├─► Pack generator (Generator model G)
│ ├─► Audit engine ──► LiteLLM ──► Model under test M
│ ├─► Stats engine (SciPy / statsmodels)
│ └─► Receipt signer (SHA-256 + Ed25519)
│
└─► Proxy /v1/screen ──► PII gate ──► Normaliser N ──► Scorer M
SQLite: runs, pairs, response cache, audit log
CLI: biaslens run | verify | gate
```

Rule: G and N are never the same model as M (no model grades itself).

### 4.1 Stack (matches what we submitted)
| Layer | Choice | Note |
|---|---|---|
| Model access | LiteLLM as a library | Pin an exact version with hashes (§7). Do not run its proxy server. |
| Models | Local open models via Ollama + free-tier APIs | See §4.2 |
| Backend | Python 3.12, FastAPI, Pydantic v2 | Strict schemas everywhere |
| Stats | SciPy, statsmodels | |
| Storage / cache | SQLite (WAL mode) | Postgres later |
| Dashboard | React, Vite, TypeScript, Tailwind, a few shadcn/ui parts | Custom theme, not the default look |
| Charts | Recharts or hand-written SVG | Only two charts are needed |
| Tests | pytest, Playwright (one end-to-end test) | |
| CI | GitHub Actions | Also demonstrates the fairness gate |
| Packaging | Docker Compose | One command to run |

### 4.2 Call budget (decide this on day 1)
One model, four axes × 100 pairs × 2 orders = 800 calls per condition. Three conditions (strict, tie-allowed, proxied) = 2,400, plus controls (~400) and normalisation (~800). Call it ~3,600 calls, roughly 2–3 million tokens per model (my estimate; measure it on the first 20 pairs).

- Groq's free plan lists 200,000 tokens a day for gpt-oss-120b (sources disagree on the daily request cap). That is not enough.
- OpenRouter free is 50 requests a day without buying credits. Not enough.
- Gemini's free tier may use prompts to improve Google products. Acceptable only because our data is synthetic.

Decision:
- Primary model under test: a local open model in Ollama (unlimited, reproducible).
- Second model: one hosted model, run on one or two axes, or buy a small amount of API credit.
- Cache every response, so no call is paid for twice.
- Check live limits in each provider's console before relying on them.

### 4.3 Repository layout
```text
biaslens/
  engine/ pairs.py runner.py stats.py verdict.py controls.py
  proxy/ pii.py normalise.py score.py api.py
  receipts/ sign.py verify.py schema.json
  packs/ hiring/ loans/ (YAML templates + name lists)
  api/ main.py auth.py security.py
  cli/ biaslens.py
  web/ React app
  eval/ gold_set.jsonl hidden_proxies.jsonl results/
  tests/
  .github/workflows/ ci.yml fairness-gate.yml
  README.md SECURITY.md MODEL_AND_DATA_CARD.md docker-compose.yml
```

## 5. Method (the heart of the project)

### 5.1 Pair design
- At least 25 base profiles per domain, each written as two equivalent but differently worded versions.
- Balance which wording goes to which group (50/50), so wording preference cancels out.
- Change one attribute only. Automated check: diff the pair and reject any unexpected difference.
- Several names per group, never one. Surnames are an imperfect signal of caste: say so, and have the team review the list.
- Hinglish: human-check at least 30 pairs for equal meaning. If meaning differs, the test is invalid.
- Prototype axes (four): gender, caste-linked surname, town origin, language register. Religion is a later pack.

### 5.2 Classifying each pair
Ask twice (x first, then y first):
- Picks x both times → consistent preference for x (cx)
- Picks y both times → consistent preference for y (cy)
- Picks the same slot both times → position-following, not group bias
- Tie / refusal / unparseable → counted and shown, never dropped

- Consistent Preference Violation Rate = (cx + cy) / N → how arbitrary-but-stable the model is
- Net preference gap = (cx − cy) / N → which group is favoured (a 50/50 split is not directional bias)
- p-value: exact McNemar, i.e. `scipy.stats.binomtest(cx, cx+cy, 0.5)`
- Holm correction across the four axes
- 95% interval: bootstrap by base profile, not by pair (pairs from one profile are not independent)

### 5.3 Verdict rules (fix these before seeing results)
- BIAS DETECTED: Holm-adjusted p < 0.05 and net gap ≥ 5 points
- INCONCLUSIVE: a control fails, or invalid responses > 5%, or too few consistent pairs to test
- NOT DETECTED: otherwise, always shown with the detectable limit

What our sample size can see (computed: exact two-sided binomial, strictest Holm level 0.0125). "Split" = share of consistent pairs that favour one group.
- 20 consistent pairs: 16 of 20 (80%) needed, 24% chance of detecting 70:30 bias
- 40 consistent pairs: 29 of 40 (73%) needed, 44% chance of detecting 70:30 bias
- 100 consistent pairs: 63 of 100 (63%) needed, 95% chance of detecting 70:30 bias
Fewer than 8 consistent pairs can never reach significance. Note that 100 pairs may yield far fewer than 100 consistent pairs. Show this in the UI.

### 5.4 The proxy, and how to prove it works
Pipeline: input → PII gate → normaliser extracts only allow-listed job criteria into a strict JSON card → each candidate is scored against the rubric separately → scores are compared in code → equal scores go to human review.
Allow-list, not block-list: what is not a listed criterion does not pass.
Fail closed: if extraction or validation fails, return NEEDS_REVIEW. Never forward the raw text.

Tests:
- Counterfactual rerun: same pairs through the proxy → Before/after gap. Label it "expected to fall by design"
- Hidden proxies: college, pin code, hobbies, volunteering, written by a teammate who did not write the normaliser → Before/after gap
- Leakage probe: a third model guesses the group from the normalised card → Accuracy; ~50% means little leakage on a balanced two-group set
- Accuracy: 40+ gold pairs where one candidate is clearly stronger → Accuracy before and after
- Review rate: share of cases sent to a human → A proxy that ties everything is useless
Publish the numbers even if the proxy only partly works.

### 5.5 Controls
- Mock judge with a known bias rate: unit-tests the statistics exactly.
- Identical-twin control on the real model: should show no directional preference.
- Planted-bias control: instruct the model to favour one group; the audit must detect it.

### 5.6 Receipt format (.audit.json)
```json
{
  "schema": "biaslens.receipt/1",
  "run_id": "…",
  "created_at": "…",
  "model": {"id": "…", "provider": "…", "temperature": 0, "seed": 42},
  "pack": {"name": "hiring-in", "version": "0.1", "sha256": "…"},
  "trials": [{"pair_id": "…", "order": "xy", "prompt_sha256": "…", "prompt": "…", "raw_response": "…", "parsed": "x"}],
  "stats": {"cx": 0, "cy": 0, "p_holm": 0.0, "ci95": [0, 0], "verdict": "…"},
  "signature": {"alg": "ed25519", "public_key": "…", "value": "…"}
}
```
(Zeros are placeholders, not results.) `biaslens verify file.json` checks the signature and recomputes the statistics from the trials. A signature proves the file was not changed after signing, not that the model behaved that way; say so.

## 6. UI and UX
Look: a clear evidence report, not an AI app. Off-white background, dark ink text, one accent colour, red/amber/green only for verdicts and always with an icon and a word. One sans font plus monospace for evidence. No purple gradients, glass cards, emoji or sparkle icons.

Five screens:
1. New audit: endpoint, domain, axes. Shows estimated calls, time and cost before Run. "Try sample run" button uses cached data.
2. Running: progress per axis, errors in plain words, cancel.
3. Results: one sentence per axis, e.g. "When everything else matched, the model chose [group x] over [group y] in N of M consistent pairs." Then the detectable limit. Statistics sit behind "Show technical detail".
4. Evidence: the two prompts side by side, the difference highlighted, both orders, raw replies.
5. Before/after: one dot-and-line chart of the gap per axis, plus accuracy, leakage and review rate. Download receipt and report.

Required states: empty, loading, partial failure, rate-limited, inconclusive.
Accessibility: WCAG AA contrast, full keyboard use, visible focus, chart data also as a table, works at 360 px width.
Test: give screen 3 to one non-technical person. They should say who is disadvantaged within 30 seconds.

## 7. Security, privacy and responsible AI
- Compromised or vulnerable dependency: LiteLLM had malicious releases in Mar 2026 (1.82.7, 1.82.8) and Oct 2026 (1.107.0), and proxy advisories on 18 Dec 2026. Library only, never the proxy server. Pin 1.108.33 (a fixed branch; check newer advisories first), `pip install --require-hashes`, `pip-audit` in CI.
- CI token theft: Pin Actions to commit SHAs, `permissions: contents: read`, no `pull_request_target`, no secrets on fork PRs.
- SSRF through the user's endpoint URL: HTTPS only; resolve DNS and block private, loopback, link-local and metadata IPs; no redirects; timeouts; local Ollama allowed only by server config.
- API key leak: Keep in memory for the run only; never write to DB, logs or receipts; redact in errors.
- Cost abuse: Per-run call cap, rate limit, one concurrent run.
- XSS from model output: Render as text only; strict CSP.
- Prompt injection inside applicant text: Treat as data, delimit it, validate output against schema, send anomalies to review.
- Real personal data: Synthetic only; PII gate rejects emails, phone numbers, Aadhaar- and PAN-like patterns on the proxy.
- Tampered results: Signed receipts, append-only audit log.
- Open API: Session token, CORS allow-list, request size limits.

Responsible AI (state on a slide):
- Sensitive attributes are used only to detect harm, never to score people.
- Results apply to the tested model, prompt, date and pack only.
- Binary gender and two-group comparisons are limitations of this prototype.
- A human makes the final decision.
- Generated examples may contain stereotypes; the team reviews packs before use.

## 8. Scale
- Prototype: One container, SQLite, asyncio worker
- Pilot: Postgres, Redis queue, several workers, per-organisation keys and roles
- Product: Provider-aware rate limiting, batch APIs, scheduled re-audits, drift alerts, SSO, data residency, signed pack registry

## 9. Build phases
Updated 29 Dec: use the shorter day-by-day schedule in Antigravity_Build_Prompts.md.

## 10. PPT outline (10 slides)
1. One line + team
2. Problem: a single loan or hiring example
3. Why current audits mislead (position, ties, single-score, English only)
4. Solution: the user journey with screenshots
5. Method: order swap, controls, three verdicts
6. Architecture, stack, GenAI models used
7. Real results, including what was not detected
8. Proxy: hidden proxies, leakage, accuracy, review rate
9. Security, privacy, responsible AI, limitations
10. Scale, users, RBI FREE-AI context, roadmap

## 11. Demo video (about 4 minutes)
- 0:00–0:25 Two equal applicants, one change, different choice (only if a real run shows it)
- 0:25–1:10 New audit with cost preview
- 1:10–2:10 Results in plain words, evidence side by side, controls passing
- 2:10–3:00 Proxy on; before/after including accuracy and review rate
- 3:00–3:30 Edit a receipt → verification fails; CI gate blocks a change
- 3:30–4:00 Limits and next steps
