import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "AFI · Architecture" };

const kindCls: Record<string, string> = {
  human: "border-destructive/50 bg-destructive/10 text-destructive",
  det: "border-primary/50 bg-primary/10 text-primary",
  ai: "border-warning/50 bg-warning/10 text-warning",
  data: "border-border bg-muted/50 text-foreground/80",
  app: "border-border bg-card text-foreground",
};

function Box({ kind, title, children }: { kind: keyof typeof kindCls; title: string; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-md border p-3", kindCls[kind])}>
      <div className="text-xs font-bold">{title}</div>
      {children && <div className="mt-1 text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

function Arrow({ label }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-1 py-1 text-xs text-muted-foreground">
      <ArrowDown className="size-3" />
      {label}
    </div>
  );
}

export default function Architecture() {
  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Govern" }, { label: "Architecture" }]}
        title="The model is a component of the system, not the system"
        soWhat="Four n8n workflows orchestrate the work; Postgres is the system of record and the policy enforcer; the model generates and interprets inside a harness of contracts, controls and human authority."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">System map</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="flex flex-col">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Box kind="app" title="Web app (Next.js on Vercel)">
                  Market, Overview, Intelligence, Pricing, Ask AFI, Evidence Chat, Actions, Governance. Server side database access only.
                </Box>
                <Box kind="app" title="MCP endpoint /api/mcp">
                  Read only tools for any MCP client, running as afi_mcp_readonly.
                </Box>
              </div>
              <Arrow label="writes requests, jobs, reviews · reads evidence" />
              <Box kind="data" title="Supabase Postgres · schema afi (system of record)">
                Queues, experiments, run × product labels, verified rates, factor effects, proposals, reviews, prompt registry, append only audit. Least privilege roles and row level security.
              </Box>
              <Arrow label="n8n pulls work (no inbound exposure)" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Box kind="det" title="AFI 01 Intake">
                  Deterministic gate: authority, provider, scope, ambiguity. Expands the 2⁴ factorial.
                </Box>
                <Box kind="ai" title="AFI 02 Measurement">
                  Recommendation Agent + strict JSON Extractor, contract check, alias mapping, APR claim check, bounded retry.
                </Box>
                <Box kind="ai" title="AFI 03 Decision">
                  Evidence pack with IDs → Strategic Action Agent → fidelity, citation and authority controls → human review form.
                </Box>
                <Box kind="det" title="AFI 04 Pricing monitor">
                  Daily snapshot, peer median and rank, red flags on change of state. No model call.
                </Box>
              </div>
              <Arrow label="model calls (two per run, one per proposal)" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Box kind="ai" title="Managed OpenAI endpoint">
                  gpt-5.4-nano for measurement; gpt-5.4-mini for proposals.
                </Box>
                <Box kind="human" title="Human authority">
                  Approve, revise, reject, escalate. Owns prompts, the verified rate table and every pricing decision.
                </Box>
              </div>
              <Arrow label="offline analytics" />
              <Box kind="data" title="Python inference">
                Firth penalized logistic (primary), linear probability model (robustness), Wilson intervals. Results written back to factor_effects.
              </Box>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">The secret sauce</CardTitle>
            </CardHeader>
            <CardContent className="pt-2 text-sm">
              <p className="text-muted-foreground">A competitor can rebuild the canvas in a day. It cannot rebuild what accumulates:</p>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
                <li>
                  <b>Experiment memory.</b> Randomized, lineage tracked runs that explain why a product wins or loses, not just whether it appears.
                </li>
                <li>
                  <b>Verified truth.</b> A dated, sourced rate table that checks what the AI says and powers the daily pricing monitor.
                </li>
                <li>
                  <b>Decision memory.</b> Every human decision and reason code, retrieved into the next proposal.
                </li>
              </ol>
              <p className="mt-3 text-xs text-muted-foreground">
                Feedback loop: Capture → Aggregate → Retrieve → Improve → Retest. The model is never retrained online; humans own every change.
              </p>
            </CardContent>
          </Card>

          <Card className="gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Live, staged, simulated</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 pt-2 text-sm">
              {[
                ["LLM recommendation runs (238)", "live", "good"],
                ["Verified competitor rates", "verified", "good"],
                ["Daily monitor history", "carried forward", "warning"],
                ["Scenario lab revenue figures", "illustrative", "warning"],
                ["Approved experiment execution", "out of scope", "muted"],
                ["Email alerting", "pilot extension", "muted"],
              ].map(([label, tag, tone]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span>{label}</span>
                  <Badge
                    className={
                      tone === "good"
                        ? "bg-good text-good-foreground"
                        : tone === "warning"
                          ? "bg-warning text-warning-foreground"
                          : "bg-secondary text-secondary-foreground"
                    }
                  >
                    {tag}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Connect an MCP client</CardTitle>
            </CardHeader>
            <CardContent className="pt-2 text-sm">
              <p>
                Streamable HTTP, stateless, read only. Tools: <code className="rounded bg-muted px-1 text-xs">get_visibility_summary</code>,{" "}
                <code className="rounded bg-muted px-1 text-xs">get_profile_rates</code>, <code className="rounded bg-muted px-1 text-xs">get_factor_effects</code>,{" "}
                <code className="rounded bg-muted px-1 text-xs">get_pricing_position</code>, <code className="rounded bg-muted px-1 text-xs">get_apr_outlook</code>.
              </p>
              <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs">{`{ "mcpServers": { "afi": {
  "command": "npx",
  "args": ["mcp-remote", "https://<your-app>.vercel.app/api/mcp"]
} } }`}</pre>
            </CardContent>
          </Card>
        </div>
      </div>

      <StakeholderTraceability />
      <Roadmap />
    </>
  );
}

const trace: { request: string; response: string; href: string; label: string; status: "shipped" | "next" | "out" }[] = [
  { request: "Competitor rates in the product group", response: "Verified rate table for the flat cash back group, with source URLs and observation dates.", href: "/pricing", label: "Pricing", status: "shipped" },
  { request: "Daily automatic check with a red flag and email when we are the highest-rate provider", response: "AFI 04 snapshots daily, flags a change of state, and the alerts cron emails each flag once.", href: "/pricing", label: "Pricing", status: "shipped" },
  { request: "Optimal rate trade-off between attracting new customers and protecting existing revenue", response: "Scenario lab models the net revenue trade-off across candidate rates.", href: "/pricing", label: "Pricing", status: "shipped" },
  { request: "A coefficient for each factor", response: "Firth, AME and linear estimates per factor, per product, with intervals and p-values.", href: "/intelligence", label: "Intelligence", status: "shipped" },
  { request: "Consumer refinancing", response: "A refinancing and balance-transfer product group using the same factorial design.", href: "/architecture", label: "Roadmap", status: "next" },
  { request: "Chip packaging", response: "Out of scope for a card-visibility platform; the method transfers to supplier qualification.", href: "/architecture", label: "Roadmap", status: "out" },
];

function TraceBadge({ status }: { status: "shipped" | "next" | "out" }) {
  if (status === "shipped") return <Badge className="bg-good text-good-foreground">Shipped</Badge>;
  if (status === "next") return <Badge className="bg-warning text-warning-foreground">Next</Badge>;
  return <Badge variant="secondary">Out of scope</Badge>;
}

function StakeholderTraceability() {
  return (
    <Card className="mt-4 gap-0">
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Stakeholder feedback traceability</CardTitle>
        <p className="text-xs text-muted-foreground">Each request mapped to the response it drove and where it lives in the product.</p>
      </CardHeader>
      <CardContent className="pt-2">
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-[13px]">
            <thead className="bg-muted/60">
              <tr className="[&>th]:h-9 [&>th]:px-3 [&>th]:text-left [&>th]:text-[11px] [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide">
                <th>Request</th>
                <th>Response</th>
                <th>Where</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trace.map((t) => (
                <tr key={t.request} className="border-t transition-colors hover:bg-muted/40 [&>td]:px-3 [&>td]:py-2 [&>td]:align-top">
                  <td className="font-medium">{t.request}</td>
                  <td className="text-muted-foreground">{t.response}</td>
                  <td>
                    <Link href={t.href} className="text-primary hover:underline">{t.label}</Link>
                  </td>
                  <td><TraceBadge status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function Roadmap() {
  const shipped = [
    "Four n8n workflows (intake, measurement, decision, pricing monitor)",
    "AI Shelf Map and market comparison",
    "APR Outlook with FOMC scenarios",
    "Grounded Evidence Chat with citations",
    "In-app human review",
    "Daily monitor and alert email",
    "Read-only MCP endpoint",
  ];
  const next = [
    "Price-to-visibility elasticity experiment",
    "Refinancing and balance-transfer product group, same factorial design",
    "Multi-model comparison across providers",
    "Optional low-latency webhook mode via an ngrok static domain",
  ];
  const out = [
    "Chip packaging and semiconductor supplier analysis",
  ];
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="gap-0">
        <CardHeader className="pb-0">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <span className="size-2 rounded-full bg-good" /> Shipped
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-3">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {shipped.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </CardContent>
      </Card>
      <Card className="gap-0">
        <CardHeader className="pb-0">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <span className="size-2 rounded-full bg-warning" /> Next
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-3">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {next.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </CardContent>
      </Card>
      <Card className="gap-0">
        <CardHeader className="pb-0">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <span className="size-2 rounded-full bg-muted-foreground" /> Out of scope
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-3 text-sm text-muted-foreground">
          <ul className="list-disc space-y-1.5 pl-5">
            {out.map((s) => <li key={s}>{s}</li>)}
          </ul>
          <p className="mt-2 text-xs">
            A card-visibility platform does not analyze semiconductor supply. The same randomized-factorial method does transfer to supplier qualification, where it could score vendors on measurable attributes.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
