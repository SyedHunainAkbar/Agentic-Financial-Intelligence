import type { Metadata } from "next";
import { getPricing, getProducts, getAprOutlook } from "@/lib/queries";
import { resolvePageTarget, tabTitle } from "@/lib/page-target";
import { dataAsOfNow } from "@/lib/meta";
import { GapTrend } from "@/components/Charts";
import { RateForm, ScenarioLab } from "@/components/PricingTools";
import { safe } from "@/components/Setup";
import { ErrorState, EmptyState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { ChartCard } from "@/components/ChartCard";
import { PeerRatesTable, RedFlags } from "./PricingTables";
import { PricingTabs } from "./PricingTabs";
import { OutlookPanel } from "./OutlookPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return { title: tabTitle("Pricing", ctx.product_name) };
}

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  const r = await safe(() => Promise.all([getPricing(ctx.product_id), getProducts(), getAprOutlook(ctx.product_id)]));
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [pricing, products, outlook] = r.data;
  const pos = pricing.position;
  const targetRow = pricing.peers.find((p: any) => p.product_id === ctx.product_id);
  const others = pricing.peers.filter((p: any) => p.product_id !== ctx.product_id);

  const kpis: Kpi[] = pricing.hasMonitor
    ? [
        {
          label: `The ${ctx.product_name} minimum APR`,
          value: pos ? `${pos.target.toFixed(2)}%` : "n/a",
          chip: pos?.isHighest ? { text: "highest in group", tone: "bad" } : { text: `rank ${pos?.rank} of ${(pos?.peers ?? 0) + 1}`, tone: "neutral" },
          context: "Advertised floor, verified",
          tone: pos?.isHighest ? "flag" : "default",
        },
        {
          label: "Gap to peer median",
          value: pos ? `${pos.gap >= 0 ? "+" : ""}${pos.gap} bps` : "n/a",
          chip: pos?.change != null ? { text: `${pos.change > 0 ? "+" : ""}${pos.change} bps d/d`, tone: pos.change > 0 ? "bad" : "good" } : undefined,
          context: `Median ${pos?.median.toFixed(2)}% across ${pos?.peers} peers`,
          tone: "default",
        },
        {
          label: "Gap to lowest peer",
          value: pos ? `+${pos.gapLowest} bps` : "n/a",
          context: `Lowest ${pos?.lowest.toFixed(2)}%`,
          tone: "default",
        },
        {
          label: "Route",
          value: pos?.route?.replaceAll("_", " ") ?? "n/a",
          context: `Snapshot ${pos?.date} · materiality 50 bps`,
          chip: pos?.route === "MONITOR" ? { text: "monitor", tone: "good" } : { text: "review", tone: "bad" },
          tone: pos?.route === "MONITOR" ? "default" : "flag",
        },
      ]
    : [
        {
          label: `The ${ctx.product_name} minimum APR`,
          value: targetRow ? `${targetRow.purchase_apr_min.toFixed(2)}%` : "n/a",
          context: targetRow ? `Verified ${targetRow.observed}` : "No verified rate",
          tone: "default",
        },
        { label: "Gap to peer median", value: "n/a", context: "Monitor not yet run", tone: "default" },
        { label: "Gap to lowest peer", value: "n/a", context: "Monitor not yet run", tone: "default" },
        { label: "Route", value: "not run", context: "No snapshot for this target", tone: "default" },
      ];

  const monitor = (
    <div className="flex flex-col gap-4">
      <KpiStrip items={kpis} />

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.65fr_1fr]">
        {pricing.hasMonitor ? (
          <ChartCard
            title="Day over day position"
            description={`${pricing.history.length} daily snapshots. Gap between the ${ctx.product_name} minimum APR and the peer median, in basis points.`}
            chart={<GapTrend history={pricing.history} />}
            columns={[
              { key: "d", label: "Date" },
              { key: "gap", label: "Gap bps", numeric: true },
              { key: "target", label: "Target %", numeric: true },
              { key: "median", label: "Median %", numeric: true },
            ]}
            rows={pricing.history as any}
            csvFilename={`${ctx.product_id}-pricing-gap-history.csv`}
            className="h-full"
            footer="Days without a new verified observation carry the last verified rate forward; no rate change is ever inferred."
          />
        ) : (
          <Card className="flex flex-col gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Day over day position</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 items-center pt-2">
              <EmptyState
                icon={LineChart}
                title="Monitor not yet run for this target"
                description={`The daily pricing monitor has no snapshots for ${ctx.label}. Record a verified rate and run the monitor to create the first snapshot.`}
                action={{ label: "Run the monitor", href: "/ask" }}
              />
            </CardContent>
          </Card>
        )}

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Verified rates in the product group</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <PeerRatesTable data={pricing.peers} target={ctx.product_id} />
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0" data-tour="red-flags">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Red flags</CardTitle>
          <p className="text-xs text-muted-foreground">Raised on a change of state; each stays open until a person acknowledges it.</p>
        </CardHeader>
        <CardContent className="pt-2">
          {pricing.alerts.length === 0 ? (
            <EmptyState title="No alerts for this target" description={`No pricing red flags have been raised for ${ctx.label}.`} />
          ) : (
            <RedFlags data={pricing.alerts} />
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Record a competitor rate change</CardTitle>
            <p className="text-xs text-muted-foreground">
              An analyst confirms the change on the issuer&apos;s page and records it with the source. Everything after that is automatic and audited.
            </p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <RateForm products={products} />
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">What the monitor does not do</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>It does not scrape issuer websites. Verified entry with a source URL is the control.</li>
              <li>It does not change prices. Every flag routes to Product and Pricing review with decision authority HUMAN_ONLY.</li>
              <li>It compares minimum purchase APR, the advertised floor. Real pricing is tiered by credit profile.</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      {targetRow && (
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Pricing scenario lab</CardTitle>
            <p className="text-xs text-muted-foreground">How low to go to attract new customers while protecting revenue from existing ones.</p>
          </CardHeader>
          <CardContent className="pt-2">
            <ScenarioLab current={targetRow.purchase_apr_min} peers={others.map((p: any) => ({ name: `${p.issuer} ${p.product_name}`, apr: p.purchase_apr_min }))} />
          </CardContent>
        </Card>
      )}
    </div>
  );

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Analyze" }, { label: "Pricing" }, { label: ctx.product_name }]}
        title={`The ${ctx.product_name} rate, every day and its outlook`}
        soWhat={`AFI 04 snapshots verified rates for the flat cash back group, computes the ${ctx.product_name} position, and raises a red flag on a change of state. The Outlook tab projects APR under Fed scenarios. The workflow never reprices.`}
        dataAsOf={dataAsOfNow()}
        csv={{
          filename: `${ctx.product_id}-verified-rates.csv`,
          columns: [
            { key: "issuer", label: "Issuer" },
            { key: "product_name", label: "Product" },
            { key: "purchase_apr_min", label: "Min APR" },
            { key: "purchase_apr_max", label: "Max APR" },
            { key: "observed", label: "Observed" },
          ],
          rows: pricing.peers as any,
        }}
        pngName={`afi-pricing-${ctx.product_id}`}
      />

      <PricingTabs monitor={monitor} outlook={<OutlookPanel outlook={outlook} ctx={ctx} />} />
    </>
  );
}
