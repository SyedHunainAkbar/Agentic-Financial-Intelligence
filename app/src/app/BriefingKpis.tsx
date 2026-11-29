"use client";
import { Card } from "@/components/ui/card";
import { CountUp } from "@/components/CountUp";
import { Sparkline } from "@/components/Sparkline";
import { cn } from "@/lib/utils";

export type HeadlineKpi = {
  label: string;
  value: number;
  decimals: number;
  suffix?: string;
  prefix?: string;
  context: string;
  chip?: { text: string; tone: "good" | "bad" | "neutral" };
  spark?: number[];
  flag?: boolean;
};

export function BriefingKpis({ items }: { items: HeadlineKpi[] }) {
  return (
    <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((k) => (
        <Card key={k.label} className={cn("gap-0 p-4", k.flag && "border-t border-t-destructive")}>
          <div className="eyebrow">{k.label}</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-[28px] leading-none font-semibold tabnum">
              {k.prefix}
              <CountUp value={k.value} decimals={k.decimals} />
              {k.suffix}
            </span>
            {k.chip && (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 font-mono text-[11px] tabnum",
                  k.chip.tone === "good" && "bg-good/15 text-good",
                  k.chip.tone === "bad" && "bg-destructive/15 text-destructive",
                  k.chip.tone === "neutral" && "bg-muted text-muted-foreground"
                )}
              >
                {k.chip.text}
              </span>
            )}
          </div>
          <div className="mt-1.5 text-xs text-muted-foreground">{k.context}</div>
          {k.spark && k.spark.length > 1 && <Sparkline data={k.spark} className="mt-2" />}
        </Card>
      ))}
    </div>
  );
}
