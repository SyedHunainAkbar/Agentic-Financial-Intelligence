"use client";
import { useState } from "react";
import { CellChart } from "./Charts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type Cell = { id: string; runs: number; recommended: number; rate_pct: number; ci_low_pct: number; ci_high_pct: number };
const F = [
  { key: "apr", bit: 8, label: "APR importance", low: "Pays in full", high: "Carries a balance" },
  { key: "simplicity", bit: 4, label: "Simplicity", low: "Will optimize", high: "Wants simple" },
  { key: "fee", bit: 2, label: "Annual fee sensitivity", low: "Fee is fine", high: "No annual fee" },
  { key: "rewards", bit: 1, label: "Rewards maximization", low: "Not the goal", high: "Maximize rate" },
] as const;

function Stat({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "up" | "down" }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-1 font-mono text-xl font-semibold tabnum",
          tone === "up" && "text-good",
          tone === "down" && "text-destructive"
        )}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>
    </div>
  );
}

export default function ProfileExplorer({ cells, overall }: { cells: Cell[]; overall: number }) {
  const [id, setId] = useState(6);
  const cell = cells.find((c) => c.id === `C${id}`);
  const delta = cell ? cell.rate_pct - overall : 0;

  return (
    <div className="flex flex-col gap-4">
      <Card className="gap-0">
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Build a consumer profile</CardTitle>
          <p className="text-xs text-muted-foreground">Each profile is one randomized cell of the 2⁴ factorial design (12 to 15 runs each).</p>
        </CardHeader>
        <CardContent className="pt-2">
          <div className="grid grid-cols-1 gap-x-7 gap-y-3 sm:grid-cols-2">
            {F.map((f) => (
              <div key={f.key} className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{f.label}</span>
                <ToggleGroup
                  type="single"
                  size="sm"
                  variant="outline"
                  value={id & f.bit ? "high" : "low"}
                  onValueChange={(v) => {
                    if (!v) return;
                    setId(v === "high" ? id | f.bit : id & ~f.bit);
                  }}
                  aria-label={f.label}
                >
                  <ToggleGroupItem value="low" className="h-7 px-2.5 text-xs">
                    {f.low}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="high" className="h-7 px-2.5 text-xs">
                    {f.high}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            ))}
          </div>
          {cell && (
            <>
              <Separator className="my-4" />
              <div className="grid max-w-2xl grid-cols-3 gap-4">
                <Stat label="Recommended" value={`${cell.rate_pct}%`} note={`${cell.recommended} of ${cell.runs} runs`} />
                <Stat label="95% interval" value={`${cell.ci_low_pct}-${cell.ci_high_pct}%`} note="Wilson score" />
                <Stat
                  label="vs all profiles"
                  value={`${delta >= 0 ? "+" : ""}${delta.toFixed(1)} pp`}
                  note={`overall ${overall}%`}
                  tone={delta >= 0 ? "up" : "down"}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm font-semibold">All 16 profiles</CardTitle>
          <span className="text-xs text-muted-foreground">Selected in teal · whiskers are 95% Wilson intervals · hover for detail</span>
        </CardHeader>
        <CardContent className="pt-2">
          <CellChart cells={cells} highlight={`C${id}`} />
        </CardContent>
      </Card>
    </div>
  );
}
