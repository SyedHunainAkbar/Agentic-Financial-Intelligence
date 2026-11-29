# Design system: enterprise analytics console

Reference products for look and feel: Databricks SQL, Linear, Vercel dashboard, Datadog, Bloomberg-lite.
The app must read as an internal decision platform at a bank or asset manager, not a landing page or editorial article.

## Stack
- Tailwind CSS v4 + shadcn/ui (Radix primitives). Components live in `app/src/components/ui/`.
- Charts: Recharts. Tables: TanStack Table. Command palette: cmdk. Icons: lucide-react.
- Fonts via next/font: Inter (UI), JetBrains Mono (numbers, IDs, SQL, code). No serif fonts anywhere.

## Tokens
- Neutral zinc scale for surfaces and text. Dark mode is the default; light mode supported.
- One brand accent: teal `#0F766E` (light) / `#2DD4BF` (dark), used for primary actions and the target series only.
- Risk/authority: burgundy `#9F1239` / `#FB7185`, used only for red flags and human-only decisions.
- Status colors (good, warning, critical) only with an icon and label.
- Radius 6px. Borders 1px zinc-200 / zinc-800. No shadows except popovers. No gradients.
- Type scale: 12 / 13 / 14 / 16 / 20 / 24. Page titles 20px semibold. Body 13 to 14px.
- All numbers use tabular-nums and mono font; percentages right-aligned in tables.

## Layout
- App shell: 56px top bar (logo, workspace switcher "Target: <issuer product>", environment badge "PROD", ⌘K search, theme toggle, n8n and database status dots) + 240px collapsible left sidebar grouped by section (Analyze, Operate, Govern) + content area max 1440px.
- Every page: breadcrumb, title, one-line "So what" summary, then a KPI strip (4 tiles: label, value, delta or CI, sparkline where useful), then tabs or a 12-column grid of cards.
- Density: 8px grid, 16px card padding, compact tables (36px rows), sticky table headers.
- Footer status bar (24px): data as of timestamp, experiment ID, model, region.

## Behavior
- Every chart: hover tooltip, legend for 2+ series, table view toggle, CSV download.
- Loading skeletons, empty states with next action, error states with the database error class.
- Keyboard: ⌘K palette (navigate pages, switch target, run demo step), focus rings, aria labels.
- Must fit 390px wide with no horizontal scroll; sidebar collapses to a sheet on mobile.

## Copy
- Concise, precise, issuer-neutral. No em dashes. Illustrative figures labeled "Illustrative".
- Never show a number that is not read from the database.
