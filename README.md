# Agentic Financial Intelligence (AFI)

**A governed decision platform that measures how AI assistants recommend credit cards, monitors competitive pricing every day, and turns the evidence into actions a human must approve.**

[![Live app](https://img.shields.io/badge/Live_app-Vercel-black?logo=vercel)](https://agentic-financial-intelligence.vercel.app) [![License: MIT](https://img.shields.io/badge/License-MIT-informational)](LICENSE) ![Tests](https://img.shields.io/badge/production_tests-15%2F15_passing-0F766E)

`Next.js 15 / TypeScript` · `PostgreSQL / Supabase` · `n8n (4 workflows)` · `Agentic RAG` · `Model Context Protocol` · `Python (Firth logistic, LPM)`

> **Live app:** [agentic-financial-intelligence.vercel.app](https://agentic-financial-intelligence.vercel.app) &nbsp;·&nbsp; **MCP endpoint:** `https://agentic-financial-intelligence.vercel.app/api/mcp` (read only)

![AFI Executive Briefing](docs/images/briefing.png)

---

## The problem

Consumers increasingly ask AI assistants which credit card to choose, which turns AI recommendations into a distribution channel that no product team can measure with rigor today. The manual alternative, prompting a chatbot and pasting answers into a spreadsheet, produces small and confounded samples, inconsistent coding, unchecked claims about pricing, and decisions with no audit trail. AFI replaces that with a randomized experiment, a verified rate table, and a governed path from evidence to human-approved action.

Capital One Quicksilver is the public case study. All data is public, synthetically generated, or manually verified; no customer data is used.

## Headline results

From 238 completed runs (233 on validated v2 prompts) across 16 randomized consumer profiles:

- **8.6% overall**: Quicksilver reached an AI assistant's top 3 in 20 of 233 runs.
- **80% in the strongest profile**: 12 of 15 runs, when the shopper wants simplicity and no annual fee, pays in full, and is not maximizing rewards. Twelve of sixteen profiles never recommended it.
- **Highest rate at 18.74%, +25 bps to the median**: the highest of its four verified peers, and 100 bps above the lowest; AFI 04 raises this as a red flag routed to human review.
- **Pass-through β 1.03**: a Fed move passes through to card APR roughly one for one, so rank is stable across Hold, Cut and Hike scenarios.
- **$0.49 per experiment**: the measured token cost of all 238 runs at list-price assumptions.
- **107× value to cost**: analyst time saved per experiment relative to that model cost. Model cost is negligible; value is driven by analyst time and decision quality.

Simplicity (+17 pp) and no annual fee (+10 pp) pull Quicksilver into the top 3; rewards maximization (−16 pp) pushes it out; APR importance is not significant. A Firth penalized logistic regression and a linear probability model agree within half a point on every factor.

## Data science and predictive analytics

| Method | Purpose | Result |
|---|---|---|
| Randomized 2⁴ factorial design | Isolate the causal effect of four consumer priorities on AI recommendations | 16 profiles, 238 of 240 runs certified |
| Firth penalized logistic regression | Estimate each factor's effect when many cells have few or zero positives | Simplicity +17.4 pp, no annual fee +10.5 pp, rewards seeking −15.7 pp; APR not significant |
| Average marginal effects and linear probability model | Translate odds into percentage points and check robustness | Both models agree within half a point on every factor |
| Wilson confidence intervals | Honest uncertainty on small sample rates | 8.6% overall (5.6% to 12.9%); 80% in the strongest profile |
| Multi target inference with evidence sufficiency | Estimate drivers for every tracked card, not only the case study | Cards with too few positives are labeled insufficient rather than estimated |
| APR pass through regression (FRED prime vs card APR) | Predict how card rates move with Fed policy | β 1.03; FOMC hold, cut and hike scenarios |
| Rolling origin backtests (ARIMAX, damped ETS vs naive) | Test whether a daily APR forecast adds value | 24 backtests; no model beat no change, so AFI reports intervals instead of a false forecast |
| Market concentration (HHI) | Measure how concentrated AI recommendations are | HHI 1,989 across the peer group |

The Python inference lives in [`ml/`](ml) and writes its estimates back to Postgres, where the app, the agent and the MCP server read them.

## Architecture

```mermaid
flowchart TB
  subgraph Product["Product surface"]
    APP["Next.js app on Vercel<br/>server-side DB access only"]
    MCP["/api/mcp<br/>read-only MCP tools"]
  end
  DB[("Supabase Postgres · schema afi<br/>queues · experiments · run × product labels<br/>verified rates · effects · proposals · reviews<br/>prompt registry · append-only audit")]
  subgraph N8N["n8n orchestration (pulls work; no inbound exposure)"]
    A1["AFI 01 Intake gate"]
    A2["AFI 02 Measurement"]
    A3["AFI 03 Strategic action"]
    A4["AFI 04 Pricing monitor"]
  end
  LLM["Managed OpenAI endpoint"]
  HUMAN["Human authority<br/>approve · revise · reject · escalate"]
  PY["Python inference<br/>Firth logistic · LPM · Wilson CIs"]
  APP -->|requests, jobs, reviews| DB
  DB -->|evidence| APP
  MCP -->|afi_mcp_readonly| DB
  N8N <-->|afi_n8n role| DB
  A2 --> LLM
  A3 --> LLM
  A3 --> HUMAN
  PY --> DB
```

## Features

| Area | What it does |
|---|---|
| **Executive Briefing and AI Shelf Map** | One screen headline, four live KPIs and a scatter of every tracked card by APR and AI recommendation rate, for any of 14 target cards. |
| **AI Analyst (agentic RAG)** | Plans and calls up to 5 read only tools over the evidence layer, retrieves with BM25, and cites every row it uses; an uncited answer triggers a cited synthesis or a safe fallback. |
| **Grounded answers** | A deterministic mode answers from verified data with no generation, and a numeric check flags any figure that does not match its source row. |
| **Intelligence** | Firth logistic, average marginal effects and linear estimates per factor, with intervals, p values and a 16 profile matrix. |
| **Pricing and APR Outlook** | Daily position against peers, red flags emailed once to a human, a rate and revenue scenario lab, and FOMC scenarios with a pass through of 1.03. |
| **Actions and human review** | The agent proposes, five deterministic controls check it, and a person approves, revises, rejects or escalates with a reason code that feeds the next proposal. |
| **Scenarios** | 15 one click test cases covering normal, edge, rejection, failure and human review paths, all passing in production. |
| **Orchestration, economics and MCP** | Live queue and event timeline, per call token and cost ledger, and a read only MCP endpoint for any AI client. |

<table>
<tr><td><img src="docs/images/ai_analyst.png" alt="AI Analyst with cited evidence"/><br/><sub><b>AI Analyst:</b> agentic tool loop with cited evidence</sub></td>
<td><img src="docs/images/human_review.png" alt="Human review"/><br/><sub><b>Actions:</b> deterministic controls, then a human decision</sub></td></tr>
<tr><td><img src="docs/images/intelligence_factors.png" alt="Factor effects"/><br/><sub><b>Intelligence:</b> factor coefficients and intervals</sub></td>
<td><img src="docs/images/pricing_monitor.png" alt="Pricing monitor"/><br/><sub><b>Pricing:</b> daily position and red flags</sub></td></tr>
<tr><td><img src="docs/images/scenarios.png" alt="Scenarios"/><br/><sub><b>Scenarios:</b> 15 production test cases</sub></td>
<td><img src="docs/images/ai_analyst_trace.png" alt="Agent trace"/><br/><sub><b>Agent trace:</b> every tool call inspectable</sub></td></tr>
</table>

### n8n orchestration

<table>
<tr><td><img src="docs/images/n8n/afi01_intake.png" alt="AFI 01"/><br/><sub><b>AFI 01</b> Intake gate</sub></td>
<td><img src="docs/images/n8n/afi02_measurement.png" alt="AFI 02"/><br/><sub><b>AFI 02</b> Measurement engine</sub></td></tr>
<tr><td><img src="docs/images/n8n/afi03_strategic_action.png" alt="AFI 03"/><br/><sub><b>AFI 03</b> Strategic action and human review</sub></td>
<td><img src="docs/images/n8n/afi04_pricing_monitor.png" alt="AFI 04"/><br/><sub><b>AFI 04</b> Daily pricing monitor</sub></td></tr>
</table>

![Recommendation rate by consumer profile](docs/images/AFI_40_Quicksilver_Cell_Rates.png)

## Testing and reliability

- **15 of 15 production test cases pass**, run live against the deployed app and published workflows; each is one click on the Scenarios page.
- **Extraction contract:** exact three recommendation compliance rose from 60% to 100% on the same inputs after a prompt redesign and a deterministic check; 238 of 240 runs then certified, with 2 safe skips and no fabricated rows.
- **Fail closed AI:** per IP and global budgets, a logged usage ledger, 20 second timeouts, and grounded fallbacks mean the product never fails open.
- **Unit tests** cover chat grounding, retrieval, the agent loop and budgets (`npm test`).

## How it is governed

- **Least-privilege roles.** `afi_n8n` operates but cannot delete; `afi_app` reads and submits requests and reviews; `afi_mcp_readonly` is read only. No function is callable by `PUBLIC`.
- **Row-level security.** Policies scope every write to its role; the workflow role reads the prompt registry but receives `permission denied` on any write, so the system cannot rewrite its own instructions.
- **Append-only audit.** Updates and deletes on `afi.audit_events` and `afi.action_reviews` raise exceptions, so the trail cannot be altered.
- **Human authority.** The system measures, flags and proposes. Changing APR or fees, publishing content, and contacting customers are never automated; every proposal needs a human decision with a reason code.
- **Deterministic controls.** Numeric fidelity, citation validity and authority bounds are checked in code before a proposal reaches a reviewer; a model can never bypass them.

## Engineering decisions

- **A queue, not webhooks.** The orchestrator runs on a private machine. The app writes requests and jobs to Postgres and n8n claims them atomically with `FOR UPDATE SKIP LOCKED`. Nothing on the orchestrator is exposed to the internet, and the app keeps serving evidence when n8n is offline.
- **Grounded chat fallback.** Evidence Chat builds a context pack with IDs and calls the model only when a key is configured. On any error or a 20 second timeout, it answers from the same pack with a keyword-matched template and identical citations, so the feature never fails open or fabricates a number.
- **No daily APR forecast.** Across 24 rolling-origin backtests, no candidate model (ARIMAX on prime, damped ETS) beat the no-change forecast at any horizon. Rather than ship a forecast that is not better than naive, AFI reports the no-change value with intervals derived from the backtest errors, and models rate moves through transparent FOMC scenarios instead.

## Run it yourself

1. Create a Postgres or Supabase project and run the migrations in `sql/` in order (`001` onward); set the role passwords for `afi_n8n`, `afi_app` and `afi_mcp_readonly`.
2. Copy `app/.env.example` to `app/.env.local` and fill in the two connection strings, the demo passcode, and the optional AI, email and cron secrets.
3. Install and run the app: `cd app && npm install && npm run dev`.
4. Import the four workflows from `n8n/` into your own n8n instance with your credentials; they poll Postgres and need no inbound exposure.
5. Deploy `app/` to Vercel, setting the same environment variables; the included `vercel.json` schedules the daily keepalive and alert crons.
6. Optional: connect an MCP client with `{ "mcpServers": { "afi": { "command": "npx", "args": ["mcp-remote", "https://agentic-financial-intelligence.vercel.app/api/mcp"] } } }`.

## Repository

```text
app/        Next.js app: pages, API routes, read-only MCP endpoint, Vercel crons
sql/        Migrations (run in order) and test fixtures
n8n/        Four sanitized workflows and a setup guide
ml/         Firth logistic and linear probability models, inference outputs
docs/       Setup, specification and images
evidence/   Curated execution screenshots
```

---

Built by **Syed Hunain Akbar** · [LinkedIn](https://www.linkedin.com/in/syed-hunain-akbar/) · [GitHub](https://github.com/SyedHunainAkbar)
