import { ScenarioChart, IndustryChart } from "@/components/Charts";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { EmptyState } from "@/components/States";
import { OutlookTables } from "./OutlookTables";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp } from "lucide-react";
import type { AprOutlook, TargetContext } from "@/lib/queries";

export function OutlookPanel({ outlook, ctx }: { outlook: AprOutlook; ctx: TargetContext }) {
  if (!outlook.hasRate) {
    return (
      <div className="mt-4">
        <EmptyState
          icon={TrendingUp}
          title="No verified rate for this product; Outlook needs one"
          description={`${ctx.label} has no verified minimum APR. Record one on the Monitor tab so the margin over prime and the FOMC scenarios can be computed.`}
          action={{ label: "Record a verified rate", href: `/pricing?target=${ctx.product_id}` }}
        />
      </div>
    );
  }

  const t = outlook.target!;
  const nq = outlook.nextQuarter;
  const pt = outlook.passthrough;
  const rank = outlook.overallRank;

  const kpis: Kpi[] = [
    {
      label: "Prime rate now",
      value: outlook.primeNow ? `${outlook.primeNow.value.toFixed(2)}%` : "n/a",
      context: outlook.primeNow ? `FRED DPRIME, as of ${outlook.primeNow.date}` : "no data",
      tone: "default",
    },
    {
      label: `${t.product_name} margin over prime`,
      value: `${t.margin.toFixed(2)} pp`,
      context: `APR ${t.apr_min.toFixed(2)}% − prime ${outlook.primeNow?.value.toFixed(2)}%`,
      tone: "accent",
    },
    {
      label: "Next-quarter industry APR",
      value: nq ? `${nq.point.toFixed(2)}%` : "n/a",
      ci: nq ? `80% band ${nq.lo80.toFixed(2)}–${nq.hi80.toFixed(2)}%` : undefined,
      context: nq ? `quarter ${nq.quarter}` : "no forecast",
      tone: "default",
    },
    {
      label: "Pass-through β",
      value: pt ? pt.beta.toFixed(2) : "n/a",
      ci: pt ? `95% CI ${pt.ciLow.toFixed(2)}–${pt.ciHigh.toFixed(2)}` : undefined,
      context: pt ? `R² ${pt.r2.toFixed(2)} · ${pt.nQuarters} quarters` : "no estimate",
      tone: "default",
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip items={kpis} />

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">{t.product_name} APR under FOMC scenarios</CardTitle>
            <p className="text-xs text-muted-foreground">
              Projected minimum APR at each FOMC decision date under Hold, Cut 25 and Hike 25, with the dashed peer median. Scenario moves are capped at two meetings.
            </p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <ScenarioChart scenarios={outlook.scenarios} peerMedian={outlook.peerMedianByDate} target={t.product_name} />
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Rank by scenario and date</CardTitle>
            <p className="text-xs text-muted-foreground">Highest-rate rank among the {rank?.n ?? 0} products with a verified rate.</p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <OutlookTables.RankTable rows={outlook.rankByScenarioDate} />
          </CardContent>
        </Card>
      </div>

      {rank && pt && (
        <div className="rounded-md border-l-2 border-l-primary bg-primary/10 px-3.5 py-2.5 text-sm">
          Rank under every scenario: <b>{rank.rank} of {rank.n}</b>. Fed moves shift every card about one for one (β = {pt.beta.toFixed(2)}); only the margin changes
          position.
        </div>
      )}

      <Card className="gap-0">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Industry average card APR</CardTitle>
          <p className="text-xs text-muted-foreground">
            FRED TERMCBCCALLNS since 2015 plus the forecast, with 80% and 95% intervals.
          </p>
        </CardHeader>
        <CardContent className="pt-2">
          <IndustryChart data={outlook.industry} />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.65fr_1fr]">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Forecast backtest</CardTitle>
            <p className="text-xs text-muted-foreground">Rolling-origin error by model and horizon; the reported model is highlighted.</p>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <OutlookTables.BacktestTable rows={outlook.backtest} selected="naive" />
            <p className="mt-3 text-xs text-muted-foreground">
              No candidate model beat the no-change forecast across 24 rolling backtest points, so the no-change forecast is reported with intervals from the backtest
              errors.
            </p>
          </CardContent>
        </Card>

        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Method and sources</CardTitle>
          </CardHeader>
          <CardContent className="flex-1 pt-2">
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>
                Prime rate:{" "}
                <a className="text-primary hover:underline" href="https://fred.stlouisfed.org/series/DPRIME" target="_blank" rel="noreferrer">
                  FRED DPRIME
                </a>
                . Industry card APR:{" "}
                <a className="text-primary hover:underline" href="https://fred.stlouisfed.org/series/TERMCBCCALLNS" target="_blank" rel="noreferrer">
                  FRED TERMCBCCALLNS
                </a>
                .
              </li>
              <li>Card APR = prime + margin; the margin is derived from verified rates only.</li>
              <li>Scenarios are capped at two moves (50 bps total), a conservative twelve month band.</li>
              <li>The forecast is of the industry average, not any issuer&apos;s pricing decision.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
