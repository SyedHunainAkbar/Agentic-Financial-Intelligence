import Link from "next/link";
import type { Metadata } from "next";
import { getEvidence, getIntegrity, getPricing } from "@/lib/queries";
import { resolvePageTarget, tabTitle } from "@/lib/page-target";
import { dataAsOfNow } from "@/lib/meta";
import { ProfileMatrix } from "@/components/ProfileMatrix";
import { profileLabel } from "@/lib/labels";
import { safe } from "@/components/Setup";
import { ErrorState, InsufficientEvidence, EmptyState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { ChartCard } from "@/components/ChartCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return { title: tabTitle("Overview", ctx.product_name) };
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;

export default async function Overview({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  const r = await safe(() => Promise.all([getEvidence(ctx.product_id), getIntegrity(), getPricing(ctx.product_id)]));
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [ev, integ, pricing] = r.data;
  if (!ev) return <ErrorState message="No evidence for the selected target." />;

  const insufficient = ev.evidence === "INSUFFICIENT";
  const best = [...ev.cells].sort((a, b) => b.rate_pct - a.rate_pct)[0];
  const zeroCells = ev.cells.filter((c) => c.recommended === 0).length;
  const pos = pricing.position;
  const openAlerts = pricing.alerts.filter((a: any) => a.status === "OPEN");
  const rank3Share = ev.overall.recommended ? Math.round((100 * ev.overall.rank3) / ev.overall.recommended) : 0;

  const kpis: Kpi[] = [
    {
      label: "AI recommendation rate",
      value: pct1(ev.overall.rate_pct),
      context: `${ctx.product_name} in the AI's top 3`,
      ci: `${ev.overall.recommended} of ${ev.overall.runs} runs`,
      tone: "accent",
    },
    {
      label: "Strongest niche",
      value: best ? pct1(best.rate_pct) : "n/a",
      context: best ? profileLabel(Number(best.id.slice(1))) : "No profile data",
      ci: best ? `95% CI ${pct1(best.ci_low_pct)}-${pct1(best.ci_high_pct)} · ${best.recommended}/${best.runs}` : undefined,
      tone: "accent",
    },
    {
      label: "When recommended, ranked last",
      value: ev.overall.recommended ? `${rank3Share}%` : "n/a",
      context: `Rank 1 x${ev.overall.rank1}, rank 2 x${ev.overall.rank2}, rank 3 x${ev.overall.rank3}`,
      ci: "Position within the top 3",
      tone: "accent",
    },
    {
      label: "Pricing position today",
      value: pos ? `${pos.target.toFixed(2)}%` : "n/a",
      context: pos
        ? `rank ${pos.rank} of ${pos.peers + 1}${pos.isHighest ? " · highest in group" : ""}`
        : "Monitor not yet run for this target",
      chip: pos ? { text: `${pos.gap >= 0 ? "+" : ""}${pos.gap} bps vs median`, tone: pos.gap > 0 ? "bad" : pos.gap < 0 ? "good" : "neutral" } : undefined,
      tone: pos?.isHighest ? "flag" : "default",
    },
  ];

  const cellCols = [
    { key: "label", label: "Consumer profile" },
    { key: "recommended", label: "Recommended", numeric: true },
    { key: "runs", label: "Runs", numeric: true },
    { key: "rate_pct", label: "Rate %", numeric: true },
    { key: "ci", label: "95% CI", numeric: true },
  ];
  const cellRows = [...ev.cells]
    .sort((a, b) => b.rate_pct - a.rate_pct)
    .map((c) => ({
      label: profileLabel(Number(c.id.slice(1))),
      recommended: c.recommended,
      runs: c.runs,
      rate_pct: c.rate_pct.toFixed(1),
      ci: `${c.ci_low_pct.toFixed(1)}-${c.ci_high_pct.toFixed(1)}`,
    }));

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Analyze" }, { label: "Overview" }, { label: ctx.product_name }]}
        title={`${ctx.label}: how AI assistants recommend it`}
        soWhat={
          insufficient
            ? `${ctx.label} was recommended in only ${ev.overall.recommended} of ${ev.overall.runs} runs, too few to estimate factor effects.`
            : `${ctx.label} appears in the AI's top 3 in ${pct1(ev.overall.rate_pct)} of runs. Every number is read live from the system of record.`
        }
        dataAsOf={dataAsOfNow()}
        csv={{ filename: `${ctx.product_id}-profile-rates.csv`, columns: cellCols, rows: cellRows }}
        pngName={`afi-overview-${ctx.product_id}`}
      />

      <KpiStrip items={kpis} />

      <div className="mt-5 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.65fr_1fr]" data-tour="profile-matrix">
        <ChartCard
          title={`Where ${ctx.product_name} gets recommended`}
          description={`4×4 matrix of recommendation rate by consumer priority profile. Rows are APR × Simplicity; columns are Fee sensitivity × Rewards. ${zeroCells} of ${ev.cells.length} profiles never recommend ${ctx.product_name}; hover for the Wilson 95% interval.`}
          chart={<ProfileMatrix cells={ev.cells} />}
          columns={cellCols}
          rows={cellRows}
          csvFilename={`${ctx.product_id}-profile-rates.csv`}
          className="h-full"
          footer={
            <>
              {ev.model_note} v2 prompts; {ev.overall.runs} runs analyzed.{" "}
              <Link href={`/intelligence?target=${ctx.product_id}`} className="text-primary hover:underline">
                Explore the statistics
              </Link>
            </>
          }
        />

        <div className="flex flex-col gap-4">
          <Card className="gap-0">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-semibold">Evidence status</CardTitle>
              <Badge variant={insufficient ? "secondary" : "outline"} className={insufficient ? "" : "text-primary"}>
                {ev.evidence}
              </Badge>
            </CardHeader>
            <CardContent className="pt-2">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Recommended</dt>
                <dd className="tabnum">
                  <b>{ev.overall.recommended}</b> of {ev.overall.runs} runs ({pct1(ev.overall.rate_pct)})
                </dd>
                <dt className="text-muted-foreground">Experiment</dt>
                <dd className="font-mono text-xs">{ev.experiment_id}</dd>
                <dt className="text-muted-foreground">Model</dt>
                <dd className="font-mono text-xs">{integ?.model ?? "n/a"}</dd>
                <dt className="text-muted-foreground">Open pricing alerts</dt>
                <dd className="tabnum">{openAlerts.length}</dd>
              </dl>
            </CardContent>
          </Card>

          {openAlerts[0] && (
            <Card className="gap-0 border-l-2 border-l-destructive">
              <CardContent className="pt-6">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-destructive">
                  <AlertTriangle className="size-3.5" />
                  Red flag · {openAlerts[0].alert_type.replaceAll("_", " ")}
                </div>
                <p className="text-sm">{openAlerts[0].message}</p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Routed to {openAlerts[0].owner} · decision authority {openAlerts[0].decision_authority}
                </p>
              </CardContent>
            </Card>
          )}

          <Card className="flex-1 gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">What drives it</CardTitle>
            </CardHeader>
            <CardContent className="pt-2 text-sm text-muted-foreground">
              {insufficient ? (
                <InsufficientEvidence recommended={ev.overall.recommended} runs={ev.overall.runs} product={ctx.label} />
              ) : (
                <>
                  <ul className="space-y-1.5">
                    {ev.effects
                      .filter((e) => e.avg_marginal_effect_pp !== null)
                      .sort((a, b) => (b.avg_marginal_effect_pp ?? 0) - (a.avg_marginal_effect_pp ?? 0))
                      .map((e) => {
                        const pp = e.avg_marginal_effect_pp ?? 0;
                        const name = { f_simple: "Simplicity", f_fee: "No annual fee", f_rewards: "Rewards maximization", f_apr: "APR importance" }[e.term] ?? e.term;
                        return (
                          <li key={e.id} className="flex items-center justify-between">
                            <span className="text-foreground">{name}</span>
                            <span className={`font-mono tabnum ${pp > 0 ? "text-good" : pp < 0 ? "text-destructive" : ""}`}>
                              {pp > 0 ? "+" : ""}
                              {pp.toFixed(1)} pp
                            </span>
                          </li>
                        );
                      })}
                  </ul>
                  <Separator className="my-3" />
                  <Link href={`/intelligence?target=${ctx.product_id}`} className="text-primary hover:underline">
                    See the two model comparison
                  </Link>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {!pricing.hasMonitor && (
        <div className="mt-5">
          <EmptyState
            title="Monitor not yet run for this target"
            description={`The daily pricing monitor has no snapshots for ${ctx.label}. The peer rate table is still available on the Pricing page.`}
            action={{ label: "Open Pricing", href: `/pricing?target=${ctx.product_id}` }}
          />
        </div>
      )}
    </>
  );
}
