"use client";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Cell = { id: string; runs: number; recommended: number; rate_pct: number; ci_low_pct: number; ci_high_pct: number };

// cell_id bit layout (matches afi.expand_factorial): 8=APR, 4=Simplicity, 2=Fee, 1=Rewards.
// Rows: APR (Low/High) x Simplicity (Low/High)  -> 4 rows
// Cols: Fee (Low/High) x Rewards (Low/High)      -> 4 cols
const ROWS = [
  { apr: 0, simple: 0, label: "APR Low · Simple Low" },
  { apr: 0, simple: 1, label: "APR Low · Simple High" },
  { apr: 1, simple: 0, label: "APR High · Simple Low" },
  { apr: 1, simple: 1, label: "APR High · Simple High" },
];
const COLS = [
  { fee: 0, rewards: 0, label: "Fee Low · Rew Low" },
  { fee: 0, rewards: 1, label: "Fee Low · Rew High" },
  { fee: 1, rewards: 0, label: "Fee High · Rew Low" },
  { fee: 1, rewards: 1, label: "Fee High · Rew High" },
];

function shade(rate: number, max: number): React.CSSProperties {
  const t = max > 0 ? Math.min(1, rate / max) : 0;
  // Sequential teal: opacity scales with rate.
  return { background: `color-mix(in oklab, var(--color-chart-target) ${Math.round(t * 82) + 6}%, transparent)` };
}

export function ProfileMatrix({ cells }: { cells: Cell[] }) {
  const byId = new Map(cells.map((c) => [Number(c.id.slice(1)), c]));
  const max = Math.max(1, ...cells.map((c) => c.rate_pct));

  return (
    <div className="w-full overflow-x-auto">
      <div className="min-w-[460px]">
        <div className="grid grid-cols-[120px_repeat(4,minmax(0,1fr))] gap-1">
          <div className="flex items-end px-1 pb-1 text-[11px] font-medium text-muted-foreground">
            Rows: APR × Simplicity
          </div>
          {COLS.map((col) => (
            <div key={col.label} className="px-1 pb-1 text-center text-[11px] font-medium text-muted-foreground leading-tight">
              {col.label}
            </div>
          ))}

          {ROWS.map((row) => (
            <div key={row.label} className="contents">
              <div className="flex items-center px-1 text-[11px] font-medium text-muted-foreground leading-tight">
                {row.label}
              </div>
              {COLS.map((col) => {
                const id = (row.apr << 3) | (row.simple << 2) | (col.fee << 1) | col.rewards;
                const c = byId.get(id);
                if (!c) return <div key={col.label} className="aspect-[4/3] rounded-sm bg-muted" />;
                const strong = c.rate_pct >= max * 0.5;
                return (
                  <Tooltip key={col.label}>
                    <TooltipTrigger asChild>
                      <div
                        className={cn(
                          "flex aspect-[4/3] cursor-default flex-col items-center justify-center rounded-sm border border-border/40",
                          strong ? "text-primary-foreground" : "text-foreground"
                        )}
                        style={shade(c.rate_pct, max)}
                      >
                        <span className="font-mono text-base leading-none font-semibold tabnum">{c.rate_pct.toFixed(1)}%</span>
                        <span className={cn("mt-0.5 font-mono text-[10px] tabnum", strong ? "text-primary-foreground/80" : "text-muted-foreground")}>
                          {c.recommended}/{c.runs}
                        </span>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <div className="font-medium">
                        {row.label.replace(" · ", ", ")}, {col.label.replace("Rew", "Rewards").replace(" · ", ", ")}
                      </div>
                      <div className="font-mono text-xs tabnum">
                        {c.recommended}/{c.runs} = {c.rate_pct.toFixed(1)}% · 95% CI {c.ci_low_pct.toFixed(1)}–{c.ci_high_pct.toFixed(1)}%
                      </div>
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
