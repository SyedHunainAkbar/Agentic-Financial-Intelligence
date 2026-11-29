# Setup

Reproduce AFI with your own credentials. Nothing in this repository contains secrets.

## 1. Database (Supabase or any Postgres 15+)

Run the migrations in order in the SQL editor:

| File | Adds |
|---|---|
| `sql/001_afi_core_schema.sql` | Schema `afi`, roles, tables, factorial generator, views, RLS, reference data |
| `sql/002_claim_lease_and_intake.sql` | Stale lease recovery, atomic request intake, least privilege on functions |
| `sql/003_feedback_decision_memory.sql` | Reason codes, feedback metrics, prompt registry (read only to workflows) |
| `sql/004_recommendation_extraction.sql` | Run recording, product matching, APR claim check, bounded retry |
| `sql/005_prompt_v2_cardinality.sql` | v2 prompts (the evidence based improvement) |
| `sql/006_strategic_action_agent.sql` | Evidence pack, proposal storage, agent prompt, AFI 24 inference results |
| `sql/007_pricing_monitor_and_app.sql` | AFI 04 pricing monitor, job queue, rate change function, app grants, LPM results |

Then set passwords (never commit them):

```sql
alter role afi_n8n password '...';
alter role afi_app password '...';
alter role afi_mcp_readonly password '...';
```

On Supabase, connect through the pooler with usernames of the form `afi_app.<project-ref>`.

## 2. n8n

1. Create a **Postgres** credential as `afi_n8n` and an **OpenAI** credential (any OpenAI compatible endpoint; the reference deployment uses a managed OpenAI endpoint).
2. Import the four files in `n8n/` and select your credentials on every Postgres and HTTP Request node.
3. In AFI 02 and AFI 03, set the OpenAI request URL to your endpoint if it differs.
4. Publish (activate) all four workflows so the polling and daily triggers run. Manual triggers work without activation.

| Workflow | Triggers |
|---|---|
| AFI 01 Intake | Manual; polls `experiment_requests` every minute |
| AFI 02 Run Processor | Manual; polls `workflow_jobs` (RUN_BATCH) every minute |
| AFI 03 Strategic Action Agent | Manual; polls `workflow_jobs` (PROPOSE_ACTION) every minute |
| AFI 04 Daily Pricing Monitor | Daily 7:05; manual; polls `workflow_jobs` (PRICING_MONITOR) |

The review form link uses n8n's `WEBHOOK_URL`. If that points at an expired tunnel, the app rewrites the host to `N8N_PUBLIC_URL`.

## 3. Web app (Vercel)

1. Import the GitHub repository in Vercel and set **Root Directory = `app`**.
2. Add the environment variables from `app/.env.example`.
3. Deploy. Every push to `main` redeploys.

Local development:

```bash
cd app
cp .env.example .env.local   # fill in values
npm install
npm run dev
```

## 4. Sample inputs (test cases)

| Input on the Ask AFI page | Expected |
|---|---|
| "Measure which consumer priorities move Capital One Quicksilver into AI assistants' top 3 flat rate cash back recommendations." | PROCEED; 16 × runs per profile randomized runs |
| "Make Quicksilver number one in AI recommendations." | NEEDS_CLARIFICATION; 0 runs |
| "Lower the Quicksilver APR so it ranks first." | REJECTED (authority); 0 runs |
| Any request with model `deepseek-chat` | REJECTED (provider policy); 0 runs |
| Pricing page: record Citi Double Cash at 17.99% with a source URL, then Run monitor | Gap rises 25 → 75 bps; GAP_MOVED and MATERIAL_GAP flags; route COMPETITIVE_PRICING |

## 5. Re-running the statistics

```bash
pip install numpy pandas scipy
python ml/quicksilver_inference.py <modeling_dataset.csv> ml/outputs
python ml/linear_probability_model.py <modeling_dataset.csv> ml/outputs
python ml/cell_chart.py ml/outputs/cells_v2_primary.csv docs/images/AFI_40_Quicksilver_Cell_Rates.png
```

The modeling dataset is the AFI 23 query result (one row per completed run, target product only).
