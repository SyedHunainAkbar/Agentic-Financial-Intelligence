"use client";
import { useRouter } from "next/navigation";
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

export type ShelfPoint = {
  product_id: string;
  issuer: string;
  product_name: string;
  apr: number | null;
  rate_pct: number;
  ci_low_pct: number;
  ci_high_pct: number;
  share: number;
};

const TARGET = "var(--color-chart-target)";
const CONTEXT = "var(--color-chart-context)";
const GRID = "var(--color-chart-grid)";
const MUTED = "var(--color-muted-foreground)";

function TooltipCard({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as ShelfPoint;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-popover-foreground">{p.issuer} {p.product_name}</div>
      <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono tabnum text-muted-foreground">
        <span>AI rate</span><span className="text-right text-foreground">{p.rate_pct.toFixed(1)}%</span>
        <span>95% CI</span><span className="text-right text-foreground">{p.ci_low_pct.toFixed(1)}–{p.ci_high_pct.toFixed(1)}%</span>
        <span>APR</span><span className="text-right text-foreground">{p.apr !== null ? `${p.apr.toFixed(2)}%` : "not verified"}</span>
        <span>Top-3 share</span><span className="text-right text-foreground">{p.share.toFixed(1)}%</span>
      </div>
    </div>
  );
}

export function ShelfMap({ points, target, medianApr, medianRate }: { points: ShelfPoint[]; target: string; medianApr: number; medianRate: number }) {
  const router = useRouter();
  const priced = points.filter((p) => p.apr !== null);
  const unpriced = points.filter((p) => p.apr === null).sort((a, b) => b.rate_pct - a.rate_pct);

  const aprs = priced.map((p) => p.apr as number);
  const minApr = Math.min(...aprs) - 0.6;
  const maxApr = Math.max(...aprs) + 0.6;
  const maxRate = Math.max(10, ...points.map((p) => p.ci_high_pct)) + 4;

  const go = (id?: string) => id && router.push(`/?target=${id}`);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        {/* Quadrant labels, positioned by the median split. */}
        <div className="pointer-events-none absolute inset-0 z-10 hidden sm:block">
          <span className="absolute left-14 top-2 eyebrow text-[10px] text-primary/70">Visible and competitive</span>
          <span className="absolute right-4 top-2 eyebrow text-[10px] text-muted-foreground/70">Visible despite price</span>
          <span className="absolute left-14 bottom-10 eyebrow text-[10px] text-muted-foreground/70">Priced out of the conversation</span>
          <span className="absolute right-4 bottom-10 eyebrow text-[10px] text-destructive/70">Invisible and expensive</span>
        </div>
        <ResponsiveContainer width="100%" height={380}>
          <ScatterChart margin={{ top: 20, right: 24, bottom: 36, left: 8 }}>
            <CartesianGrid stroke={GRID} />
            <XAxis
              type="number"
              dataKey="apr"
              domain={[minApr, maxApr]}
              tick={{ fontSize: 11, fill: MUTED }}
              stroke={GRID}
              tickFormatter={(v) => `${v.toFixed(1)}%`}
              label={{ value: "Verified minimum APR", position: "bottom", offset: 16, fontSize: 11, fill: MUTED }}
            />
            <YAxis
              type="number"
              dataKey="rate_pct"
              domain={[0, maxRate]}
              tick={{ fontSize: 11, fill: MUTED }}
              stroke={GRID}
              tickFormatter={(v) => `${v}%`}
              label={{ value: "AI recommendation rate", angle: -90, position: "insideLeft", fontSize: 11, fill: MUTED, style: { textAnchor: "middle" } }}
            />
            <ZAxis type="number" dataKey="share" range={[80, 700]} />
            <ReferenceLine x={medianApr} stroke={MUTED} strokeDasharray="4 4" />
            <ReferenceLine y={medianRate} stroke={MUTED} strokeDasharray="4 4" />
            <Tooltip content={<TooltipCard />} cursor={{ strokeDasharray: "3 3" }} />
            <Scatter data={priced} isAnimationActive={false} cursor="pointer" onClick={(d: any) => go(d?.product_id)}>
              {priced.map((p) => (
                <Cell
                  key={p.product_id}
                  fill={p.product_id === target ? TARGET : CONTEXT}
                  fillOpacity={p.product_id === target ? 0.9 : 0.55}
                  stroke={p.product_id === target ? TARGET : "transparent"}
                  strokeWidth={p.product_id === target ? 6 : 0}
                  strokeOpacity={0.25}
                />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      {unpriced.length > 0 && (
        <div className="rounded-md border border-dashed p-3">
          <div className="eyebrow mb-2">Rate not verified</div>
          <div className="flex flex-wrap gap-2">
            {unpriced.map((p) => (
              <button
                key={p.product_id}
                onClick={() => go(p.product_id)}
                className="flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs transition-colors hover:border-primary/50 hover:text-primary"
                title={`${p.issuer} ${p.product_name}: AI rate ${p.rate_pct.toFixed(1)}%`}
              >
                <span className={p.product_id === target ? "font-semibold text-primary" : ""}>{p.issuer} {p.product_name}</span>
                <span className="font-mono tabnum text-muted-foreground">{p.rate_pct.toFixed(1)}%</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Bubble size is share of top-3 slots. Dashed lines are the peer medians. Click any card to set it as the target.
      </p>
    </div>
  );
}
