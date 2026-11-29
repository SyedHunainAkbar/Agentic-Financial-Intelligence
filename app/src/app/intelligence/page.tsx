import Link from "next/link";
import type { Metadata } from "next";
import { getEvidence, getModelComparison, getShareOfModel } from "@/lib/queries";
import { resolvePageTarget, tabTitle } from "@/lib/page-target";
import ProfileExplorer from "@/components/ProfileExplorer";
import { EffectsChart } from "@/components/Charts";
import { safe } from "@/components/Setup";
import { ErrorState, InsufficientEvidence } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { ChartCard } from "@/components/ChartCard";
import { EffectsTable, FirthTable } from "./EffectsTable";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { dataAsOfNow } from "@/lib/meta";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = {
  f_simple: "Simplicity priority",
  f_fee: "No annual fee",
  f_rewards: "Rewards maximization",
  f_apr: "APR importance",
};
const pct1 = (v: number) => `${v.toFixed(1)}%`;

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return { title: tabTitle("Intelligence", ctx.product_name) };
}

export default async function Intelligence({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  const r = await safe(() => Promise.all([getEvidence(ctx.product_id), getModelComparison(ctx.product_id), getShareOfModel()]));
  if (r.error || !r.data?.[0]) return <ErrorState message={r.error instanceof Error ? r.error.message : "No evidence"} />;
  const [ev, models, share] = r.data;
  const ev2 = ev!;
  const insufficient = ev2.evidence === "INSUFFICIENT";

  const effectKpis: Kpi[] = models
    .filter((m) => m.term !== "f_apr")
    .map((m) => ({
      label: LABEL[m.term],
      value: `${(m.ame_pp ?? 0) > 0 ? "+" : ""}${m.ame_pp?.toFixed(1) ?? "n/a"} pp`,
      context: `Linear model ${(m.lpm_pp ?? 0) > 0 ? "+" : ""}${m.lpm_pp?.toFixed(1) ?? "n/a"} pp`,
      tone: (m.ame_pp ?? 0) > 0 ? "accent" : "flag",
    }));

  const effectChartRows = models.map((m) => ({
    term: m.term,
    label: LABEL[m.term],
    ame_pp: m.ame_pp,
    lpm_pp: m.lpm_pp,
    lpm_low: m.lpm_low,
    lpm_high: m.lpm_high,
    sig: (m.lpm_p ?? m.ame_p ?? 1) < 0.05,
  }));

  // Firth logistic (afi24_v1) is present for the case-study target only.
  const hasFirth = models.some((m) => m.firth_or !== null);

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Analyze" }, { label: "Intelligence" }, { label: ctx.product_name }]}
        title={`Why AI assistants recommend ${ctx.product_name}, and why they usually do not`}
        soWhat={`Consumer priorities were randomized across ${ev2.overall.runs} runs, so differences are causal with respect to the prompt wording. ${ctx.product_name} was in the top 3 in ${pct1(ev2.overall.rate_pct)} of runs.`}
        dataAsOf={dataAsOfNow()}
        csv={{
          filename: `${ctx.product_id}-factor-effects.csv`,
          columns: [
            { key: "term", label: "Priority" },
            { key: "ame_pp", label: "AME pp" },
            { key: "lpm_pp", label: "Linear pp" },
            { key: "lpm_p", label: "LPM p" },
          ],
          rows: models as any,
        }}
        pngName={`afi-intelligence-${ctx.product_id}`}
      />

      {insufficient ? (
        <InsufficientEvidence recommended={ev2.overall.recommended} runs={ev2.overall.runs} product={ctx.label} />
      ) : (
        <>
          <ProfileExplorer cells={ev2.cells} overall={ev2.overall.rate_pct} />

          <div className="mt-5 grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.65fr_1fr]">
            <div className="flex flex-col gap-4">
              <ChartCard
                title="Two models, one answer"
                description="Average marginal effect of each priority on the chance of being recommended, in percentage points."
                chart={<EffectsChart rows={effectChartRows} />}
                columns={[
                  { key: "label", label: "Priority" },
                  { key: "ame_pp", label: "AME pp", numeric: true },
                  { key: "lpm_pp", label: "Linear pp", numeric: true },
                  { key: "sig", label: "Significant" },
                ]}
                rows={effectChartRows.map((r) => ({
                  label: r.label,
                  ame_pp: r.ame_pp?.toFixed(1) ?? "n/a",
                  lpm_pp: r.lpm_pp?.toFixed(1) ?? "n/a",
                  sig: r.sig ? "yes" : "no",
                }))}
                csvFilename={`${ctx.product_id}-factor-effects.csv`}
                footer="Firth penalized logistic average marginal effect (AME) is primary; the linear probability model (LPM) is the robustness check. They agree within about a point on every factor."
              />
              <KpiStrip items={effectKpis} />
            </div>

            <Card className="flex flex-col gap-0">
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Factor effects table</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {hasFirth
                    ? "Firth logistic (log odds, odds ratio, 95% CI, p) beside the average marginal effect and linear model."
                    : "AME (primary) with the linear model estimate, 95% CI and p value."}
                </p>
              </CardHeader>
              <CardContent className="flex-1 pt-2">
                {hasFirth && (
                  <div className="mb-4">
                    <div className="mb-1.5 text-xs font-medium text-muted-foreground">Firth penalized logistic regression</div>
                    <FirthTable data={models} />
                  </div>
                )}
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Average marginal effect and linear probability model</div>
                <EffectsTable data={models} />
                <p className="mt-3 text-xs text-muted-foreground">
                  {hasFirth
                    ? "Firth handles separation from rare positives; the AME puts it on a percentage-point scale, and the LPM is the robustness check."
                    : "Why penalized logistic: rare positives cause separation under standard maximum likelihood. The LPM is easier to read but can predict outside 0 to 1, which is why the AME stays primary."}
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <div className="mt-5 grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Share of model: who wins the recommendation</CardTitle>
            <p className="text-xs text-muted-foreground">Share of all top 3 slots across completed runs, among tracked products.</p>
          </CardHeader>
          <CardContent className="flex-1 space-y-2 pt-2">
            {share.length === 0 && <p className="text-xs text-muted-foreground">Competitor labels appear once run × product observations are loaded.</p>}
            {share.map((s: any) => (
              <div key={s.product_id}>
                <div className="flex justify-between text-sm">
                  <span className={cn(s.product_id === ctx.product_id && "font-semibold")}>
                    {s.issuer} {s.product_name}
                  </span>
                  <span className="font-mono tabnum">{s.share_pct.toFixed(1)}%</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-secondary">
                  <div
                    className={cn("h-2 rounded-full", s.product_id === ctx.product_id ? "bg-primary" : "bg-chart-context")}
                    style={{ width: `${Math.min(100, s.share_pct * 2)}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">How to read this, and what it does not show</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>
                <b className="text-foreground">Causal for prompt wording only.</b> Priorities were randomized in the prompt; this is not a study of real consumers.
              </li>
              <li>
                <b className="text-foreground">One model, one point in time.</b> gpt-5.4-nano through a managed OpenAI endpoint; results can drift, which is why reruns are cheap and versioned.
              </li>
              <li>
                <b className="text-foreground">Measurement was validated first.</b> The exact three contract rose from 60% to 100% after the v2 prompt fix.
              </li>
              <li>
                <b className="text-foreground">Compare products with the switcher.</b> The same randomized runs estimate every peer; see the{" "}
                <Link href={`/market?target=${ctx.product_id}`} className="text-primary hover:underline">
                  market heatmap
                </Link>
                .
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
