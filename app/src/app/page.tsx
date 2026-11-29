import Link from "next/link";
import type { Metadata } from "next";
import { getBriefing, getPeerVisibility, getEvidence } from "@/lib/queries";
import { resolvePageTarget } from "@/lib/page-target";
import { dataAsOfNow } from "@/lib/meta";
import { formatTimestamp } from "@/lib/format";
import { safe } from "@/components/Setup";
import { ErrorState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { BriefingKpis, type HeadlineKpi } from "./BriefingKpis";
import { ShelfMap, type ShelfPoint } from "@/components/ShelfMap";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Gavel, Lightbulb, Scale, TrendingUp } from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return {
    title: "Executive Briefing",
    description: `How AI assistants recommend ${ctx.label}, measured, monitored and governed.`,
  };
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;

function StatusDot({ status }: { status: "active" | "idle" | "never" }) {
  const map = { active: "bg-good", idle: "bg-warning", never: "bg-muted-foreground" };
  return <span className={`size-2 rounded-full ${map[status]}`} />;
}

export default async function BriefingPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  const r = await safe(() => Promise.all([getBriefing(ctx.product_id), getPeerVisibility(), getEvidence(ctx.product_id)]));
  if (r.error || !r.data || !r.data[0]) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [b, peers, ev] = r.data;
  const brief = b!;

  // Shelf map points: APR from the verified-rate list, share from top-3 slots.
  const aprById = new Map((ev?.pricing as any[] | undefined)?.map((p) => [p.id, p.purchase_apr_min]) ?? []);
  const totalRec = peers.reduce((s, p) => s + p.recommended, 0) || 1;
  const shelf: ShelfPoint[] = peers.map((p) => ({
    product_id: p.product_id,
    issuer: p.issuer,
    product_name: p.product_name,
    apr: aprById.has(p.product_id) ? Number(aprById.get(p.product_id)) : null,
    rate_pct: p.rate_pct,
    ci_low_pct: p.ci_low_pct,
    ci_high_pct: p.ci_high_pct,
    share: (100 * p.recommended) / totalRec,
  }));
  const pricedAprs = shelf.filter((s) => s.apr !== null).map((s) => s.apr as number).sort((a, b) => a - b);
  const medianApr = pricedAprs.length ? pricedAprs[Math.floor((pricedAprs.length - 1) / 2)] : 18.5;
  const rates = shelf.map((s) => s.rate_pct).sort((a, b) => a - b);
  const medianRate = rates.length ? rates[Math.floor((rates.length - 1) / 2)] : 10;

  // Hero headline generated from live data.
  const headline =
    brief.target.evidence === "INSUFFICIENT"
      ? `AI assistants recommend ${brief.target.product_name} in ${pct1(brief.rate_pct)} of conversations, too rarely to model its drivers.`
      : `AI assistants recommend ${brief.target.product_name} in ${pct1(brief.rate_pct)} of conversations${
          brief.isHighest ? ", and it carries the highest rate in its group." : brief.rank ? `, ranking ${brief.rank} of ${(brief.peers ?? 0) + 1} on price.` : "."
        }`;

  const kpis: HeadlineKpi[] = [
    {
      label: "AI recommendation rate",
      value: brief.rate_pct,
      decimals: 1,
      suffix: "%",
      context: `${brief.recommended} of ${brief.runs} randomized runs`,
      spark: brief.rateSpark.length > 1 ? brief.rateSpark : undefined,
    },
    {
      label: "Strongest profile rate",
      value: brief.best?.rate_pct ?? 0,
      decimals: 1,
      suffix: "%",
      context: brief.best ? `95% CI ${pct1(brief.best.ci_low_pct)}–${pct1(brief.best.ci_high_pct)}` : "No profile data",
    },
    brief.aprMin === null
      ? {
          label: "Gap to peer median",
          value: 0,
          decimals: 0,
          valueText: "Rate not verified",
          context: "No verified rate on file for this card",
          chip: { text: "Not in the verified rate table", tone: "neutral" },
        }
      : {
          label: "Gap to peer median",
          value: brief.gapBps ?? 0,
          decimals: 0,
          prefix: (brief.gapBps ?? 0) >= 0 ? "+" : "",
          suffix: " bps",
          context: `Minimum APR ${brief.aprMin.toFixed(2)}%`,
          chip: brief.isHighest ? { text: "highest in group", tone: "bad" } : undefined,
          flag: brief.isHighest,
        },
    {
      label: "Cost per experiment",
      value: brief.costPerExperiment,
      decimals: 2,
      prefix: "$",
      context: `${brief.runs} runs, modeled at list price`,
      chip: { text: "negligible", tone: "good" },
    },
  ];

  const topEffectText = brief.topEffects.length
    ? brief.topEffects.map((e) => `${e.label} (+${e.pp.toFixed(1)} pp)`).join(" and ")
    : "no factor significantly lifts it";
  const bottomText = brief.bottomEffect ? `${brief.bottomEffect.label} (${brief.bottomEffect.pp.toFixed(1)} pp)` : null;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Briefing" }]}
        title={headline}
        soWhat={`Data as of ${dataAsOfNow()} · ${brief.runs} randomized runs across the peer group. Every number is read live from the system of record.`}
        dataAsOf={dataAsOfNow()}
        pngName="afi-briefing"
      />

      <div data-tour="briefing">
        <BriefingKpis items={kpis} />
      </div>

      {/* Insight cards */}
      <div className="stagger mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="gap-0">
          <CardHeader className="pb-0">
            <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
              <Lightbulb className="size-4 text-primary" />
              What we found
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 text-sm text-muted-foreground">
            {brief.target.evidence === "INSUFFICIENT" ? (
              <p>{brief.target.product_name} was recommended too rarely ({brief.recommended} of {brief.runs}) to estimate factor effects.</p>
            ) : (
              <p>
                In randomized conversations, <span className="text-foreground">{topEffectText}</span> pull {brief.target.product_name} into the AI&apos;s top 3
                {bottomText ? (
                  <>
                    , while <span className="text-foreground">{bottomText}</span> is the strongest drag.
                  </>
                ) : (
                  "."
                )}
              </p>
            )}
            <Link href={`/intelligence?target=${brief.target.product_id}`} className="mt-3 inline-block text-primary hover:underline">
              See the coefficients →
            </Link>
          </CardContent>
        </Card>

        <Card className="gap-0">
          <CardHeader className="pb-0">
            <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
              <Scale className="size-4 text-primary" />
              What it means
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3 text-sm text-muted-foreground">
            <p>
              {brief.aprMin ? (
                <>
                  {brief.target.product_name} is {brief.isHighest ? "the highest-rate card in its group" : `rank ${brief.rank} of ${(brief.peers ?? 0) + 1} on price`}
                  {brief.gapBps !== null ? ` (${brief.gapBps >= 0 ? "+" : ""}${brief.gapBps} bps vs the peer median)` : ""}, yet price does not buy visibility: AI
                  recommendations track consumer priorities, not APR.
                </>
              ) : (
                <>Visibility tracks consumer priorities rather than price. A verified rate is needed to place {brief.target.product_name} on the price axis.</>
              )}
            </p>
            <div className="mt-3 flex gap-3">
              <Link href={`/pricing?target=${brief.target.product_id}`} className="text-primary hover:underline">
                Pricing →
              </Link>
              <Link href={`/market?target=${brief.target.product_id}`} className="text-primary hover:underline">
                Market map →
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-0">
          <CardHeader className="pb-0">
            <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
              <Gavel className="size-4 text-primary" />
              What a person must decide
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 pt-3 text-sm">
            {brief.openAlert ? (
              <div className="rounded-md border-l-2 border-l-destructive bg-destructive/5 px-2.5 py-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-destructive">
                  <AlertTriangle className="size-3" />
                  {brief.openAlert.alert_type.replaceAll("_", " ")}
                </div>
                <p className="mt-0.5 text-muted-foreground">{brief.openAlert.message}</p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No open pricing red flag.</p>
            )}
            {brief.pendingReview ? (
              <div className="rounded-md border px-2.5 py-1.5 text-xs">
                <div className="font-medium">Proposal awaiting review ({brief.pendingReview.route.replaceAll("_", " ")})</div>
                <p className="mt-0.5 line-clamp-2 text-muted-foreground">{brief.pendingReview.finding}</p>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No proposal awaiting review.</p>
            )}
            <div className="mt-1 flex gap-2">
              {brief.openAlert && (
                <Button asChild size="xs" variant="outline">
                  <Link href={`/pricing?target=${brief.target.product_id}`}>Review the flag</Link>
                </Button>
              )}
              {brief.pendingReview && (
                <Button asChild size="xs">
                  <Link href="/actions">Open review</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live system strip */}
      <Card className="mt-4 gap-0">
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-xs">
          <div className="flex items-center gap-2">
            {brief.workflows.map((w) => (
              <span key={w.id} className="flex items-center gap-1" title={`${w.name}: ${w.status}`}>
                <StatusDot status={w.status} />
                <span className="font-mono text-muted-foreground">{w.id.replace("AFI_", "0")}</span>
              </span>
            ))}
            <Link href="/orchestration" className="ml-1 text-primary hover:underline">
              workflows →
            </Link>
          </div>
          <span className="text-muted-foreground">
            Last monitor <span className="font-mono tabnum text-foreground/80">{brief.lastMonitorRun ?? "n/a"}</span>
          </span>
          <span className="text-muted-foreground">
            Last alert email <span className="font-mono tabnum text-foreground/80">{brief.lastAlertEmail ? formatTimestamp(brief.lastAlertEmail) : "none"}</span>
          </span>
          <span className="text-muted-foreground">
            Next FOMC <span className="font-mono tabnum text-foreground/80">{brief.nextFomc ?? "n/a"}</span>
          </span>
          <span className="text-muted-foreground">
            Pending reviews <span className="font-mono tabnum text-foreground/80">{brief.pendingReviews}</span>
          </span>
        </CardContent>
      </Card>

      {/* Signature visual: AI Shelf Map */}
      <Card className="mt-4 gap-0" data-tour="shelf-map">
        <CardHeader>
          <div className="eyebrow flex items-center gap-1.5">
            <TrendingUp className="size-3.5" />
            Signature view
          </div>
          <CardTitle className="text-sm font-semibold">AI Shelf Map</CardTitle>
          <p className="text-xs text-muted-foreground">
            Every tracked card by verified APR and AI recommendation rate. Quadrants split at the peer medians; {brief.target.product_name} carries the halo.
          </p>
        </CardHeader>
        <CardContent className="pt-2">
          <ShelfMap points={shelf} target={brief.target.product_id} medianApr={medianApr} medianRate={medianRate} />
        </CardContent>
      </Card>
    </>
  );
}
