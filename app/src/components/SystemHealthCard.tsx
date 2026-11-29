import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, Check, X } from "lucide-react";
import type { SystemHealth } from "@/lib/queries";

function YesNo({ ok }: { ok: boolean }) {
  return ok ? (
    <Badge className="gap-1 bg-good text-good-foreground">
      <Check className="size-3" /> yes
    </Badge>
  ) : (
    <Badge variant="secondary" className="gap-1">
      <X className="size-3" /> no
    </Badge>
  );
}

export function SystemHealthCard({ health }: { health: SystemHealth }) {
  const latencyTone = health.dbLatencyMs === null ? "text-muted-foreground" : health.dbLatencyMs < 400 ? "text-good" : "text-warning";
  return (
    <Card className="gap-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
          <Activity className="size-3.5 text-primary" />
          System health
        </CardTitle>
        <p className="text-xs text-muted-foreground">Live platform status, also at /api/health.</p>
      </CardHeader>
      <CardContent className="pt-2">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Database latency</dt>
          <dd className={`font-mono tabnum ${latencyTone}`}>{health.dbLatencyMs === null ? "n/a" : `${health.dbLatencyMs} ms`}</dd>
          {health.workflows.map((w) => (
            <div key={w.id} className="contents">
              <dt className="text-muted-foreground">{w.name}</dt>
              <dd className="font-mono text-xs tabnum">{w.last ?? "no activity"}</dd>
            </div>
          ))}
          <dt className="text-muted-foreground">Last monitor run</dt>
          <dd className="font-mono text-xs tabnum">{health.lastMonitorRun ?? "n/a"}</dd>
          <dt className="text-muted-foreground">pg_cron scheduled</dt>
          <dd><YesNo ok={health.cronScheduled} /></dd>
          <dt className="text-muted-foreground">Email configured</dt>
          <dd><YesNo ok={health.emailConfigured} /></dd>
          <dt className="text-muted-foreground">AI key configured</dt>
          <dd><YesNo ok={health.aiConfigured} /></dd>
          <dt className="text-muted-foreground">Commit</dt>
          <dd className="font-mono text-xs">{health.commit}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}
