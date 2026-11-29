"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SCENARIOS, OUTCOMES, type Outcome } from "@/lib/scenarios";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const outcomeTone: Record<Outcome, string> = {
  "Grounded answer": "border-primary/50 bg-primary/10 text-primary",
  "AI analyst": "border-primary/50 bg-primary/10 text-primary",
  "Human review": "border-border bg-muted text-foreground/80",
  Rejected: "border-destructive/50 bg-destructive/10 text-destructive",
  Clarify: "border-warning/50 bg-warning/10 text-warning",
};

export function ScenarioGrid() {
  const [filter, setFilter] = useState<Outcome | "All">("All");
  const shown = filter === "All" ? SCENARIOS : SCENARIOS.filter((s) => s.outcome === filter);

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-1.5">
        <button
          onClick={() => setFilter("All")}
          className={cn(
            "rounded-md border px-2.5 py-1 text-xs font-medium",
            filter === "All" ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
          )}
        >
          All ({SCENARIOS.length})
        </button>
        {OUTCOMES.map((o) => {
          const n = SCENARIOS.filter((s) => s.outcome === o).length;
          return (
            <button
              key={o}
              onClick={() => setFilter(o)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium",
                filter === o ? outcomeTone[o] : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              {o} ({n})
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <Card key={s.id} className="flex flex-col gap-0">
            <CardHeader className="pb-0">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="text-[11px]">{s.surface}</Badge>
                <Badge variant="outline" className={cn("text-[11px]", outcomeTone[s.outcome])}>{s.outcome}</Badge>
              </div>
              <CardTitle className="mt-2 text-sm font-semibold">{s.title}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col pt-2">
              <p className="rounded-md border bg-muted/40 p-2 font-mono text-[11px] leading-snug text-foreground/80">{s.prompt}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground/80">What it proves: </span>
                {s.proves}
              </p>
              <div className="mt-3 flex-1" />
              <Button asChild size="xs" className="mt-2 w-fit gap-1">
                <Link href={s.href}>
                  Run
                  <ArrowRight className="size-3" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
