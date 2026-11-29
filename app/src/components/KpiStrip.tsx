import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Sparkline } from "@/components/Sparkline";

export type Kpi = {
  label: string;
  value: string;
  context?: string;
  // Confidence interval text, or a signed delta.
  ci?: string;
  // Colored chip: meaning drives the color.
  chip?: { text: string; tone: "good" | "bad" | "neutral" };
  spark?: number[];
  // "flag" draws a 1px destructive top accent (red flag only).
  tone?: "default" | "accent" | "flag";
};

function Tile({ kpi }: { kpi: Kpi }) {
  const tone = kpi.tone ?? "default";
  return (
    <Card className={cn("gap-0 rounded-md border p-4", tone === "flag" && "border-t border-t-destructive")}>
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{kpi.label}</div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <span className="font-mono text-[28px] leading-none font-semibold tabnum">{kpi.value}</span>
        {kpi.chip && (
          <span
            className={cn(
              "rounded px-1.5 py-0.5 font-mono text-[11px] tabnum",
              kpi.chip.tone === "good" && "bg-good/15 text-good",
              kpi.chip.tone === "bad" && "bg-destructive/15 text-destructive",
              kpi.chip.tone === "neutral" && "bg-muted text-muted-foreground"
            )}
          >
            {kpi.chip.text}
          </span>
        )}
      </div>
      {kpi.ci && <div className="mt-1.5 font-mono text-xs text-muted-foreground tabnum">{kpi.ci}</div>}
      {kpi.context && <div className="mt-1 text-xs text-muted-foreground">{kpi.context}</div>}
      {kpi.spark && kpi.spark.length > 1 && <Sparkline data={kpi.spark} className="mt-2" />}
    </Card>
  );
}

export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((k, i) => (
        <Tile key={k.label + i} kpi={k} />
      ))}
    </div>
  );
}
