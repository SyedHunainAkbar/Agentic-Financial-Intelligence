# Agentic Financial Intelligence (AFI)

**A governed decision platform that measures how AI assistants recommend credit cards, monitors competitive pricing every day, and turns the evidence into actions a human must approve.**

[![CI](https://img.shields.io/badge/CI-passing-0F766E)](#) [![License: MIT](https://img.shields.io/badge/License-MIT-informational)](LICENSE) [![Deployed on Vercel](https://img.shields.io/badge/Vercel-deployed-black)](#)

`Next.js on Vercel` · `PostgreSQL / Supabase` · `n8n` · `Managed OpenAI endpoint` · `Model Context Protocol` · `Python (Firth logistic, LPM)`

> **Live app:** `https://<your-app>.vercel.app` &nbsp;·&nbsp; **MCP endpoint:** `https://<your-app>.vercel.app/api/mcp` (read only)

---

## The problem

Consumers increasingly ask AI assistants which credit card to choose, which turns AI recommendations into a distribution channel that no product team can measure with rigor today. The manual alternative, prompting a chatbot and pasting answers into a spreadsheet, produces small and confounded samples, inconsistent coding, unchecked claims about pricing, and decisions with no audit trail. AFI replaces that with a randomized experiment, a verified rate table, and a governed path from evidence to human-approved action.

Capital One Quicksilver is the public case study. All data is public, synthetically generated, or manually verified; no customer data is used.

## Headline results

From 238 completed runs (233 on validated v2 prompts) across 16 randomized consumer profiles:

- **8.6% overall** — Quicksilver reached an AI assistant's top 3 in 20 of 233 runs.
- **80% in the strongest profile** — 12 of 15 runs, when the shopper wants simplicity and no annual fee, pays in full, and is not maximizing rewards. Twelve of sixteen profiles never recommended it.
- **Highest rate at 18.74%, +25 bps to the median** — the highest of its four verified peers, and 100 bps above the lowest; AFI 04 raises this as a red flag routed to human review.
- **Pass-through β 1.03** — a Fed move passes through to card APR roughly one for one, so rank is stable across Hold, Cut and Hike scenarios.
- **$0.49 per experiment** — the measured token cost of all 238 runs at list-price assumptions.
- **107× value to cost** — analyst time saved per experiment relative to that model cost. Model cost is negligible; value is driven by analyst time and decision quality.

Simplicity (+17 pp) and no annual fee (+10 pp) pull Quicksilver into the top 3; rewards maximization (−16 pp) pushes it out; APR importance is not significant. A Firth penalized logistic regression and a linear probability model agree within half a point on every factor.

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

| Area | What it does | Screenshot |
|---|---|---|
| **Executive Briefing & AI Shelf Map** | A one-screen headline, four live KPIs, and an interactive scatter of every tracked card by APR and AI recommendation rate. | ![Briefing](docs/images/app_architecture.png) |
| **Intelligence** | Firth logistic, AME and linear estimates per factor with intervals and p-values, and a profile matrix. | ![Intelligence](docs/images/app_intelligence.png) |
| **Pricing & APR Outlook** | Daily position vs peers, red flags routed to a human and emailed once, and FOMC scenario ranks. | ![Pricing](docs/images/app_pricing.png) |
| **Ask AFI** | A deterministic gate rejects requests to act or guarantee an outcome before any model runs. | ![Ask](docs/images/app_ask_pipeline.png) |
| **Evidence Chat** | Grounded answers cited to measured runs and verified rates, with a numeric-fidelity check. | — |
| **Actions** | The agent proposes, deterministic controls check it, and a person approves, revises, rejects or escalates in the app. | — |
| **Orchestration & MCP** | Live queue, event timeline, and a read-only Model Context Protocol endpoint for any AI client. | — |

![Recommendation rate by consumer profile](docs/images/AFI_40_Quicksilver_Cell_Rates.png)

## How it is governed

- **Least-privilege roles.** `afi_n8n` operates but cannot delete; `afi_app` reads and submits requests and reviews; `afi_mcp_readonly` is read only. No function is callable by `PUBLIC`.
- **Row-level security.** Policies scope every write to its role; the workflow role reads the prompt registry but receives `permission denied` on any write, so the system cannot rewrite its own instructions.
- **Append-only audit.** Updates and deletes on `afi.audit_events` and `afi.action_reviews` raise exceptions, so the trail cannot be altered.
- **Human authority.** The system measures, flags and proposes. Changing APR or fees, publishing content, and contacting customers are never automated; every proposal needs a human decision with a reason code.
- **Deterministic controls.** Numeric fidelity, citation validity and authority bounds are checked in code before a proposal reaches a reviewer; a model can never bypass them.

## Engineering decisions

- **A queue, not webhooks.** The orchestrator runs on a private machine. The app writes requests and jobs to Postgres and n8n claims them atomically with `FOR UPDATE SKIP LOCKED`. Nothing on the orchestrator is exposed to the internet, and the app keeps serving evidence when n8n is offline.
- **Grounded chat fallback.** Evidence Chat builds a context pack with IDs and calls the model only when a key is configured. On any error or a 15-second timeout, it answers from the same pack with a keyword-matched template and identical citations, so the feature never fails open or fabricates a number.
- **No daily APR forecast.** Across 24 rolling-origin backtests, no candidate model (ARIMAX on prime, damped ETS) beat the no-change forecast at any horizon. Rather than ship a forecast that is not better than naive, AFI reports the no-change value with intervals derived from the backtest errors, and models rate moves through transparent FOMC scenarios instead.

## Run it yourself

1. Create a Postgres or Supabase project and run the migrations in `sql/` in order (`001` onward); set the role passwords for `afi_n8n`, `afi_app` and `afi_mcp_readonly`.
2. Copy `app/.env.example` to `app/.env.local` and fill in the two connection strings, the demo passcode, and the optional AI, email and cron secrets.
3. Install and run the app: `cd app && npm install && npm run dev`.
4. Import the four workflows from `n8n/` into your own n8n instance with your credentials; they poll Postgres and need no inbound exposure.
5. Deploy `app/` to Vercel, setting the same environment variables; the included `vercel.json` schedules the daily keepalive and alert crons.
6. Optional: connect an MCP client with `{ "mcpServers": { "afi": { "command": "npx", "args": ["mcp-remote", "https://<your-app>.vercel.app/api/mcp"] } } }`.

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

Author: **Syed Hunain Akbar** · [GitHub](https://github.com/SyedHunainAkbar)
