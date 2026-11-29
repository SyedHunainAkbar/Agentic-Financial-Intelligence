"use client";
import { useEffect, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Dot,
  ErrorBar,
  Label,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { profileLabel, profileLabelShort } from "@/lib/labels";
import { ChartSkeleton } from "@/components/ChartSkeleton";

const TARGET = "var(--color-chart-target)";
const FLAG = "var(--color-chart-flag)";
const CONTEXT = "var(--color-chart-context)";
const GRID = "var(--color-chart-grid)";
const MUTED = "var(--color-muted-foreground)";

const tooltipStyle = {
  background: "var(--color-popover)",
  border: "1px solid var(--color-border)",
  borderRadius: 6,
  color: "var(--color-popover-foreground)",
  fontSize: 12,
  padding: "8px 10px",
};

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;

// ---------- 16 profile recommendation rates (table-view bar list) ----------
type CellRow = { id: string; runs: number; recommended: number; rate_pct: number; ci_low_pct: number; ci_high_pct: number };

export function CellChart({ cells, highlight }: { cells: CellRow[]; highlight?: string }) {
  const mounted = useMounted();
  const rows = [...cells]
    .sort((a, b) => b.rate_pct - a.rate_pct || a.ci_high_pct - b.ci_high_pct)
    .map((c) => {
      const id = Number(c.id.slice(1));
      return { ...c, label: profileLabelShort(id), fullLabel: profileLabel(id), errHigh: Math.max(0, c.ci_high_pct - c.rate_pct) };
    });
  const top = highlight ?? rows[0]?.id;
  // At least 28px per row so 16 short labels never overlap.
  const height = Math.max(320, rows.length * 28);
  if (!mounted) return <ChartSkeleton height={height} bars={Math.min(rows.length, 16)} />;

  // 180px fixed label column plus room for bars; on a 390px phone the wrapper
  // scrolls horizontally rather than crushing the axis.
  const chart = (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} />
        <YAxis type="category" dataKey="label" width={180} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} interval={0} />
        <Tooltip
          cursor={{ fill: "var(--color-accent)", opacity: 0.4 }}
          contentStyle={tooltipStyle}
          formatter={(_v, _n, p: any) => [`${p.payload.recommended}/${p.payload.runs} (${pct1(p.payload.rate_pct)}) · 95% CI ${pct1(p.payload.ci_low_pct)}-${pct1(p.payload.ci_high_pct)}`, p.payload.fullLabel]}
          labelFormatter={() => ""}
        />
        <Bar dataKey="rate_pct" radius={[0, 3, 3, 0]} barSize={12}>
          {rows.map((r) => (
            <Cell key={r.id} fill={r.id === top ? TARGET : CONTEXT} />
          ))}
          <ErrorBar dataKey="errHigh" width={4} strokeWidth={1} stroke={MUTED} direction="x" />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[360px]">{chart}</div>
    </div>
  );
}

// ---------- ranked peer-group recommendation rate ----------
// Axis starts at 0%; value labels at the bar end; thin whisker lines (upper CI).
type RankRow = { product_id: string; label: string; rate_pct: number; ci_low_pct: number; ci_high_pct: number; recommended: number; runs: number; evidence: string };

export function PeerRateChart({ rows, target, onSelect }: { rows: RankRow[]; target: string; onSelect?: (id: string) => void }) {
  const mounted = useMounted();
  const data = rows.map((r) => ({ ...r, errLow: Math.max(0, r.rate_pct - r.ci_low_pct), errHigh: Math.max(0, r.ci_high_pct - r.rate_pct) }));
  const height = Math.max(280, rows.length * 34);
  const maxHigh = Math.max(10, ...data.map((d) => d.ci_high_pct));
  if (!mounted) return <ChartSkeleton height={height} bars={rows.length} />;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 52, bottom: 4, left: 8 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[0, Math.ceil(maxHigh / 10) * 10]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} />
        <YAxis type="category" dataKey="label" width={190} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} interval={0} />
        <Tooltip
          cursor={{ fill: "var(--color-accent)", opacity: 0.4 }}
          contentStyle={tooltipStyle}
          formatter={(_v, _n, p: any) => [`${p.payload.recommended}/${p.payload.runs} (${pct1(p.payload.rate_pct)}) · 95% CI ${pct1(p.payload.ci_low_pct)}-${pct1(p.payload.ci_high_pct)} · ${p.payload.evidence}`, p.payload.label]}
          labelFormatter={() => ""}
        />
        <Bar
          dataKey="rate_pct"
          radius={[0, 3, 3, 0]}
          barSize={14}
          cursor={onSelect ? "pointer" : undefined}
          onClick={(d: any) => onSelect?.(d?.product_id)}
        >
          {data.map((r) => (
            <Cell key={r.product_id} fill={r.product_id === target ? TARGET : CONTEXT} />
          ))}
          <ErrorBar dataKey="errHigh" width={0} strokeWidth={1} stroke={MUTED} direction="x" />
          <LabelList dataKey="rate_pct" position="right" formatter={(v: any) => pct1(Number(v))} style={{ fontSize: 11, fontFamily: "var(--font-mono)", fill: "var(--color-foreground)" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ---------- scatter: verified APR vs recommendation rate ----------
// Every point labeled with the issuer name; dashed reference at peer median APR.
type ScatterPoint = { product_id: string; label: string; issuer: string; apr: number; rate_pct: number };

export function PriceVisibilityScatter({ points, target, medianApr, onSelect }: { points: ScatterPoint[]; target: string; medianApr?: number; onSelect?: (id: string) => void }) {
  const mounted = useMounted();
  const height = 300;
  if (!mounted) return <ChartSkeleton height={height} />;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ top: 16, right: 28, bottom: 28, left: 8 }}>
        <CartesianGrid stroke={GRID} />
        <XAxis type="number" dataKey="apr" domain={["dataMin - 0.6", "dataMax + 0.6"]} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} tickFormatter={(v) => `${v.toFixed(2)}%`}>
          <Label value="Verified minimum APR" position="bottom" offset={12} fontSize={11} fill={MUTED} />
        </XAxis>
        <YAxis type="number" dataKey="rate_pct" domain={[0, "dataMax + 5"]} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} tickFormatter={(v) => `${v}%`}>
          <Label value="Recommendation rate" angle={-90} position="insideLeft" fontSize={11} fill={MUTED} style={{ textAnchor: "middle" }} />
        </YAxis>
        <ZAxis range={[90, 90]} />
        {medianApr !== undefined && (
          <ReferenceLine x={medianApr} stroke={MUTED} strokeDasharray="5 4" label={{ value: `peer median ${medianApr.toFixed(2)}%`, position: "top", fontSize: 10, fill: MUTED }} />
        )}
        <Tooltip
          cursor={{ strokeDasharray: "3 3" }}
          contentStyle={tooltipStyle}
          formatter={(_v, _n, p: any) => [`APR ${p.payload.apr.toFixed(2)}% · rate ${pct1(p.payload.rate_pct)}`, p.payload.label]}
          labelFormatter={() => ""}
        />
        <Scatter data={points} isAnimationActive={false} cursor={onSelect ? "pointer" : undefined} onClick={(d: any) => onSelect?.(d?.product_id)}>
          {points.map((p) => (
            <Cell key={p.product_id} fill={p.product_id === target ? TARGET : CONTEXT} />
          ))}
          <LabelList dataKey="issuer" position="top" style={{ fontSize: 10, fill: MUTED }} />
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
}

// ---------- daily gap to peer median (bps): step line, fitted domain ----------
type GapRow = { d: string; gap: number; target: number; median: number; highest: boolean };

export function GapTrend({ history, threshold = 50 }: { history: GapRow[]; threshold?: number }) {
  const mounted = useMounted();
  if (!history.length) return <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No snapshots yet.</div>;
  if (!mounted) return <ChartSkeleton height={260} />;

  const gaps = history.map((h) => h.gap);
  const lo = Math.min(...gaps, threshold) - 20;
  const hi = Math.max(...gaps, threshold) + 20;
  const latest = history[history.length - 1];

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={history} margin={{ top: 14, right: 60, bottom: 4, left: -8 }}>
        <CartesianGrid stroke={GRID} />
        <XAxis dataKey="d" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 10, fill: MUTED }} stroke={GRID} minTickGap={24} />
        <YAxis domain={[Math.floor(lo), Math.ceil(hi)]} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} tickFormatter={(v) => `${v}`} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v: any, _n, p: any) => [`${Math.round(v)} bps · ${p.payload.target}% vs median ${p.payload.median}%${p.payload.highest ? " · highest in group" : ""}`, "Gap to median"]}
        />
        <ReferenceLine y={threshold} stroke={FLAG} strokeDasharray="5 4" label={{ value: `Materiality ${threshold} bps`, position: "insideTopRight", fontSize: 10, fill: FLAG }} />
        <ReferenceLine y={latest.gap} stroke={TARGET} strokeOpacity={0.35} label={{ value: `latest ${Math.round(latest.gap)} bps`, position: "right", fontSize: 10, fill: TARGET }} />
        <Line
          type="stepAfter"
          dataKey="gap"
          stroke={TARGET}
          strokeWidth={2}
          isAnimationActive={false}
          dot={(props: any) => {
            const { cx, cy, payload } = props;
            // Alert markers: days where this card is highest rate in its group.
            return (
              <Dot
                key={payload.d}
                cx={cx}
                cy={cy}
                r={payload.highest ? 4 : history.length > 30 ? 2 : 3}
                fill={payload.highest ? FLAG : TARGET}
                stroke="var(--color-background)"
                strokeWidth={1.5}
              />
            );
          }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ---------- two models, one answer: AME point with LPM CI whisker ----------
type EffectRow = { term: string; label: string; ame_pp: number | null; lpm_pp: number | null; lpm_low: number | null; lpm_high: number | null; sig: boolean };

export function EffectsChart({ rows }: { rows: EffectRow[] }) {
  const mounted = useMounted();
  const data = rows.map((r) => ({
    ...r,
    ame: r.ame_pp ?? 0,
    errLow: r.lpm_pp != null && r.lpm_low != null ? Math.max(0, r.lpm_pp - r.lpm_low) : 0,
    errHigh: r.lpm_pp != null && r.lpm_high != null ? Math.max(0, r.lpm_high - r.lpm_pp) : 0,
  }));
  const height = Math.max(220, rows.length * 56);
  if (!mounted) return <ChartSkeleton height={height} bars={rows.length} />;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} layout="vertical" margin={{ top: 8, right: 24, bottom: 20, left: 24 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" domain={[-40, 70]} ticks={[-40, -20, 0, 20, 40, 60]} tickFormatter={(v) => `${v > 0 ? "+" : ""}${v} pp`} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} />
        <YAxis type="category" dataKey="label" width={150} tick={{ fontSize: 12, fill: "var(--color-foreground)" }} stroke={GRID} interval={0} />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill: "var(--color-accent)", opacity: 0.4 }}
          formatter={(_v, _n, p: any) => [`AME ${p.payload.ame_pp?.toFixed(1)} pp · linear ${p.payload.lpm_pp?.toFixed(1)} pp (CI ${p.payload.lpm_low?.toFixed(1)} to ${p.payload.lpm_high?.toFixed(1)})`, p.payload.label]}
          labelFormatter={() => ""}
        />
        <ReferenceLine x={0} stroke={MUTED} />
        <Scatter dataKey="ame" isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.term} fill={d.sig ? TARGET : CONTEXT} />
          ))}
          <ErrorBar dataKey="errHigh" width={4} strokeWidth={1.5} stroke={MUTED} direction="x" />
        </Scatter>
      </ComposedChart>
    </ResponsiveContainer>
  );
}

// ---------- APR Outlook: scenario step lines per FOMC date ----------
type ScenarioSeries = { scenario: string; label: string; points: { date: string; apr: number; rank: number; n: number }[] };

export function ScenarioChart({ scenarios, peerMedian, target }: { scenarios: ScenarioSeries[]; peerMedian: { date: string; median: number }[]; target: string }) {
  const mounted = useMounted();
  const dates = scenarios[0]?.points.map((p) => p.date) ?? [];
  const data = dates.map((d) => {
    const row: any = { date: d };
    for (const s of scenarios) row[s.scenario] = s.points.find((p) => p.date === d)?.apr ?? null;
    row.median = peerMedian.find((m) => m.date === d)?.median ?? null;
    return row;
  });
  const colors: Record<string, string> = { HOLD: TARGET, CUT_25: "var(--color-chart-4)", HIKE_25: FLAG };
  const all = data.flatMap((r) => [r.HOLD, r.CUT_25, r.HIKE_25, r.median]).filter((x) => x != null) as number[];
  const lo = Math.min(...all) - 0.3, hi = Math.max(...all) + 0.3;
  if (!mounted) return <ChartSkeleton height={280} />;

  return (
    <div>
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={data} margin={{ top: 10, right: 20, bottom: 4, left: -6 }}>
          <CartesianGrid stroke={GRID} />
          <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(2)} tick={{ fontSize: 10, fill: MUTED }} stroke={GRID} minTickGap={16} />
          <YAxis domain={[Math.floor(lo * 2) / 2, Math.ceil(hi * 2) / 2]} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} tickFormatter={(v) => `${v}%`} />
          <Tooltip contentStyle={tooltipStyle} formatter={(v: any, n: any) => [v == null ? "n/a" : `${Number(v).toFixed(2)}%`, n === "median" ? "peer median" : n]} />
          <Line type="monotone" dataKey="median" stroke={MUTED} strokeDasharray="5 4" strokeWidth={1.5} dot={false} isAnimationActive={false} name="peer median" />
          {scenarios.map((s) => (
            <Line key={s.scenario} type="stepAfter" dataKey={s.scenario} stroke={colors[s.scenario] ?? CONTEXT} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} name={s.label.split(" ")[0]} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
        <Legend color={colors.HOLD} label={`Hold (${target})`} />
        <Legend color={colors.CUT_25} label="Cut 25" />
        <Legend color={colors.HIKE_25} label="Hike 25" />
        <Legend color={MUTED} label="Peer median" dashed />
      </div>
    </div>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="inline-block h-0 w-4 border-t-2" style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid" }} />
      {label}
    </span>
  );
}

// ---------- APR Outlook: industry average history + forecast with bands ----------
type IndustryRow = { quarter: string; actual: number | null; point: number | null; lo80: number | null; hi80: number | null; lo95: number | null; hi95: number | null };

export function IndustryChart({ data }: { data: IndustryRow[] }) {
  const mounted = useMounted();
  if (!mounted) return <ChartSkeleton height={280} />;
  // Stacked areas to draw bands: base (lo95), 95 band, 80 band (transparent base).
  const series = data.map((d) => ({
    quarter: d.quarter,
    actual: d.actual,
    point: d.point,
    band95Base: d.lo95,
    band95: d.lo95 != null && d.hi95 != null ? d.hi95 - d.lo95 : null,
    band80Base: d.lo80,
    band80: d.lo80 != null && d.hi80 != null ? d.hi80 - d.lo80 : null,
  }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={series} margin={{ top: 10, right: 16, bottom: 4, left: -6 }}>
        <CartesianGrid stroke={GRID} />
        <XAxis dataKey="quarter" tickFormatter={(d: string) => d.slice(0, 4)} tick={{ fontSize: 10, fill: MUTED }} stroke={GRID} minTickGap={28} />
        <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={{ fontSize: 11, fill: MUTED }} stroke={GRID} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v: any, n: any) => {
            if (n === "actual") return [v == null ? "" : `${Number(v).toFixed(2)}%`, "Industry average"];
            if (n === "point") return [v == null ? "" : `${Number(v).toFixed(2)}%`, "Forecast"];
            return [null, null];
          }}
        />
        <Area dataKey="band95Base" stackId="b95" stroke="none" fill="transparent" isAnimationActive={false} legendType="none" />
        <Area dataKey="band95" stackId="b95" stroke="none" fill={TARGET} fillOpacity={0.1} isAnimationActive={false} legendType="none" />
        <Area dataKey="band80Base" stackId="b80" stroke="none" fill="transparent" isAnimationActive={false} legendType="none" />
        <Area dataKey="band80" stackId="b80" stroke="none" fill={TARGET} fillOpacity={0.18} isAnimationActive={false} legendType="none" />
        <Line type="monotone" dataKey="actual" stroke={MUTED} strokeWidth={1.75} dot={false} isAnimationActive={false} connectNulls={false} name="actual" />
        <Line type="monotone" dataKey="point" stroke={TARGET} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2 }} isAnimationActive={false} connectNulls={false} name="point" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
