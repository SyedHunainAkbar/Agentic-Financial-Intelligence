"use client";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type MiniChartSpec = {
  title: string;
  columns: { key: string; label: string; numeric?: boolean }[];
  rows: Record<string, unknown>[];
};

// Parse a value like "AME +17.4 pp, LPM +17.0 pp, odds ratio 71.90" to its
// first signed number, for a compact bar.
function firstNumber(v: unknown): number {
  const m = String(v ?? "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

export function ChatMiniChart({ spec }: { spec: MiniChartSpec }) {
  const [labelKey, valueKey] = [spec.columns[0]?.key ?? "label", spec.columns[1]?.key ?? "value"];
  const data = spec.rows.map((r) => ({ label: String(r[labelKey]), value: firstNumber(r[valueKey]) }));
  if (!data.length) return null;
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 30)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
        <XAxis type="number" tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} stroke="var(--color-chart-grid)" />
        <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }} stroke="var(--color-chart-grid)" interval={0} />
        <Tooltip
          contentStyle={{ background: "var(--color-popover)", border: "1px solid var(--color-border)", borderRadius: 6, fontSize: 12, color: "var(--color-popover-foreground)" }}
          formatter={(v: any) => [`${v}`, "value"]}
        />
        <Bar dataKey="value" radius={[0, 3, 3, 0]} barSize={14}>
          {data.map((d, i) => (
            <Cell key={i} fill={d.value >= 0 ? "var(--color-chart-target)" : "var(--color-chart-flag)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
