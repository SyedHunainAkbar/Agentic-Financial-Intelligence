import type { Metadata } from "next";
import { getPeerVisibility, getMultiEffects, getEvidence } from "@/lib/queries";
import { resolvePageTarget, tabTitle } from "@/lib/page-target";
import { safe } from "@/components/Setup";
import { ErrorState, EmptyState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EffectsHeatmap } from "@/components/EffectsHeatmap";
import { RankedRates, PriceScatter } from "./MarketCharts";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return { title: tabTitle("Market", ctx.product_name) };
}

function hhiLabel(hhi: number) {
  if (hhi < 1500) return "unconcentrated";
  if (hhi < 2500) return "moderately concentrated";
  return "highly concentrated";
}

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  const r = await safe(() => Promise.all([getPeerVisibility(), getMultiEffects(), getEvidence(ctx.product_id)]));
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [peers, heat, ev] = r.data;

  const totalRec = peers.reduce((s, p) => s + p.recommended, 0);
  const hhi = totalRec > 0 ? Math.round(peers.reduce((s, p) => s + Math.pow((100 * p.recommended) / totalRec, 2), 0)) : 0;
  const leader = peers[0];
  const leaderShare = leader && totalRec > 0 ? (100 * leader.recommended) / totalRec : 0;
  const runs = peers[0]?.runs ?? ev?.overall.runs ?? 0;

  const kpis: Kpi[] = [
    { label: "Products tracked", value: `${peers.length}`, context: "In the flat cash back peer group", tone: "default" },
    { label: "Top-3 slots measured", value: totalRec.toLocaleString(), context: `across ${runs.toLocaleString()} randomized runs`, tone: "accent" },
    { label: "HHI concentration", value: `${hhi.toLocaleString()}`, context: hhiLabel(hhi), tone: hhi >= 2500 ? "flag" : "default" },
    { label: "Category leader", value: `${leaderShare.toFixed(1)}%`, context: leader ? `${leader.issuer} ${leader.product_name}` : "n/a", tone: "accent" },
  ];

  const rankRows = peers.map((p) => ({
    product_id: p.product_id,
    label: `${p.issuer} ${p.product_name}`,
    rate_pct: p.rate_pct,
    ci_low_pct: p.ci_low_pct,
    ci_high_pct: p.ci_high_pct,
    recommended: p.recommended,
    runs: p.runs,
    evidence: p.evidence,
  }));

  // Scatter: verified min APR vs recommendation rate (verified-rate products only).
  const aprById = new Map((ev?.pricing as any[] | undefined)?.map((p) => [p.id, p.purchase_apr_min]) ?? []);
  const scatterPoints = peers
    .filter((p) => aprById.has(p.product_id))
    .map((p) => ({ product_id: p.product_id, label: `${p.issuer} ${p.product_name}`, issuer: p.issuer, apr: Number(aprById.get(p.product_id)), rate_pct: p.rate_pct }));
  const aprs = scatterPoints.map((p) => p.apr).sort((a, b) => a - b);
  const medianApr = aprs.length ? (aprs.length % 2 ? aprs[(aprs.length - 1) / 2] : (aprs[aprs.length / 2 - 1] + aprs[aprs.length / 2]) / 2) : undefined;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Analyze" }, { label: "Market" }, { label: ctx.product_name }]}
        title="The AI recommendation market for flat cash back cards"
        soWhat={`${peers.length} products compete for the AI's top three slots. ${ctx.label} is highlighted; click any product to open its overview.`}
      />

      <KpiStrip items={kpis} />

      {/* Two-column on large screens; three columns on wide (>=1600px) displays. */}
      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2 min-[1600px]:grid-cols-3">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Recommendation rate by product</CardTitle>
            <p className="text-xs text-muted-foreground">Share of runs placing each card in the AI top 3. Whiskers are 95% Wilson intervals. Selected target in teal.</p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            {peers.length ? (
              <RankedRates rows={rankRows} target={ctx.product_id} />
            ) : (
              <EmptyState title="No completed runs yet" description="Run an experiment to populate peer visibility." action={{ label: "Ask AFI", href: "/ask" }} />
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Price does not buy visibility</CardTitle>
            <p className="text-xs text-muted-foreground">
              Lower APR is not associated with more AI recommendations (n = {scatterPoints.length} verified). Only {scatterPoints.length} products in the group carry a
              verified minimum APR; each dot is one card, labeled by issuer, with the dashed line at the peer median APR.
            </p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            {scatterPoints.length ? (
              <PriceScatter points={scatterPoints} target={ctx.product_id} medianApr={medianApr} />
            ) : (
              <EmptyState title="No verified rates" description="Record verified rates to compare price against visibility." action={{ label: "Pricing", href: "/pricing" }} />
            )}
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0 lg:col-span-2 min-[1600px]:col-span-1">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Factor effects heatmap</CardTitle>
            <p className="text-xs text-muted-foreground">
              Average marginal effect on recommendation rate, in percentage points. Teal lifts visibility, burgundy suppresses it. Click a row to open that product.
            </p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            {heat.length ? (
              <EffectsHeatmap rows={heat} target={ctx.product_id} />
            ) : (
              <EmptyState title="No factor effects" description="Factor effects appear once inference has run for the peer group." />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
