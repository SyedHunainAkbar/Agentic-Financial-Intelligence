"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type S = {
  db_time?: string;
  last_n8n_event?: string | null;
  queued_requests?: number;
  queued_jobs?: number;
  error?: string;
};

function Dot({ tone, label, detail }: { tone: "good" | "warning" | "critical" | "idle"; label: string; detail: string }) {
  const color =
    tone === "good"
      ? "bg-good"
      : tone === "warning"
        ? "bg-warning"
        : tone === "critical"
          ? "bg-critical"
          : "bg-muted-foreground";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status" aria-label={`${label}: ${detail}`}>
          <span className={cn("size-2 rounded-full", color)} />
          <span className="hidden sm:inline">{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}

export function StatusDots() {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/status", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => alive && setS(j))
        .catch(() => alive && setS({ error: "offline" }));
    load();
    const t = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  if (!s) return <Dot tone="idle" label="DB" detail="Connecting to the database" />;

  if (s.error)
    return (
      <div className="flex items-center gap-3">
        <Dot tone="critical" label="DB" detail="Database unavailable" />
        <Dot tone="idle" label="n8n" detail="Unknown (database unavailable)" />
      </div>
    );

  const mins = s.last_n8n_event ? (Date.now() - new Date(s.last_n8n_event).getTime()) / 60000 : Infinity;
  const n8nActive = mins < 10;
  const n8nDetail = n8nActive
    ? "n8n active (wrote to the audit trail within 10 minutes)"
    : isFinite(mins)
      ? `n8n idle ${mins < 120 ? Math.round(mins) + "m" : Math.round(mins / 60) + "h"} since last heartbeat`
      : "n8n idle (no recent heartbeat)";

  return (
    <div className="flex items-center gap-3">
      <Dot tone="good" label="DB" detail="Database live" />
      <Dot tone={n8nActive ? "good" : "warning"} label="n8n" detail={n8nDetail} />
    </div>
  );
}
