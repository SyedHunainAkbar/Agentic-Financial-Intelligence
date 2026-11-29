"use client";
import { useEffect, useState } from "react";
import { Activity, Image as ImageIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Card = { id: string; name: string; trigger: string; lastActivity: string | null; events24h: number; queued: number; status: "active" | "idle" | "never" };
type Job = { job_id: string; job_type: string; status: string; created_at: string; dispatched_execution_id: string | null };
type Req = { request_id: string; request_text: string; status: string; created_at: string };
type Ev = { event_id: number; event_type: string; entity_type: string; entity_id: string; occurred_at: string; actor: string; n8n_execution_id: string | null };
type Data = { cards: Card[]; jobs: Job[]; requests: Req[]; timeline: Ev[]; unmappedTypes: string[] };

const WORKFLOW_EVENTS: Record<string, string[]> = {
  AFI_01: ["REQUEST_PROCEED", "REQUEST_REJECTED", "REQUEST_NEEDS_CLARIFICATION", "FACTORIAL_EXPANDED"],
  AFI_02: ["RUN_COMPLETE", "RUN_ERROR", "RUN_MANUAL_RECOVERY", "EXPERIMENT_COMPLETED"],
  AFI_03: ["ACTION_PROPOSED", "ACTION_REVIEWED"],
  AFI_04: ["PRICING_MONITOR_RUN"],
};

function StatusDot({ status }: { status: Card["status"] }) {
  const map = { active: "bg-good", idle: "bg-warning", never: "bg-muted-foreground" };
  const label = { active: "Active in last 24h", idle: "Idle", never: "No activity recorded" };
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span className={cn("size-2 rounded-full", map[status])} />
      {label[status]}
    </span>
  );
}

function statusTone(s: string): "default" | "secondary" | "destructive" | "outline" {
  if (/COMPLETE|DONE|PROCEED|APPROVE/i.test(s)) return "default";
  if (/ERROR|REJECT|FAIL/i.test(s)) return "destructive";
  if (/QUEUE|PENDING|VALID|DISPATCH|RUNNING/i.test(s)) return "secondary";
  return "outline";
}

function CanvasDialog({ card }: { card: Card }) {
  const [broken, setBroken] = useState(false);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs" className="gap-1.5">
          <ImageIcon className="size-3" />
          View canvas
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{card.name} workflow canvas</DialogTitle>
        </DialogHeader>
        {broken ? (
          <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-md border border-dashed text-center">
            <ImageIcon className="size-5 text-muted-foreground" />
            <p className="text-sm font-medium">Canvas image not available</p>
            <p className="max-w-sm text-xs text-muted-foreground">Add /public/canvas/{card.id}.png to show the n8n workflow canvas here.</p>
          </div>
        ) : (
          <div className="relative w-full overflow-hidden rounded-md border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/canvas/${card.id}.png`} alt={`${card.name} canvas`} className="w-full" onError={() => setBroken(true)} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function OrchestrationClient({ initial }: { initial: Data }) {
  const [data, setData] = useState<Data>(initial);
  const [filter, setFilter] = useState<string>("ALL");

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/orchestration", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => alive && !j.error && setData(j))
        .catch(() => {});
    const t = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const filtered = filter === "ALL" ? data.timeline : data.timeline.filter((e) => (WORKFLOW_EVENTS[filter] ?? []).includes(e.event_type));

  return (
    <div className="flex flex-col gap-4">
      {/* Workflow cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 min-[1600px]:grid-cols-4">
        {data.cards.map((c) => (
          <Card key={c.id} className="gap-0">
            <CardHeader className="pb-0">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold">{c.name}</CardTitle>
                <StatusDot status={c.status} />
              </div>
            </CardHeader>
            <CardContent className="pt-3">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-muted-foreground">Trigger</dt>
                <dd>{c.trigger}</dd>
                <dt className="text-muted-foreground">Last activity</dt>
                <dd className="font-mono tabnum">{c.lastActivity ?? "never"}</dd>
                <dt className="text-muted-foreground">Events 24h</dt>
                <dd className="font-mono tabnum">{c.events24h}</dd>
                <dt className="text-muted-foreground">Queued</dt>
                <dd className="font-mono tabnum">{c.queued}</dd>
              </dl>
              <div className="mt-3">
                <CanvasDialog card={c} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Architecture strip */}
      <Card className="gap-0">
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {["App", "Postgres queue", "n8n (poll, FOR UPDATE SKIP LOCKED)", "Managed OpenAI", "Postgres", "App"].map((n, i, arr) => (
              <span key={n + i} className="flex items-center gap-2">
                <span className="rounded-md border bg-muted/50 px-2 py-1 font-medium">{n}</span>
                {i < arr.length - 1 && <span className="text-muted-foreground">→</span>}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            The core workflow path uses exactly two external integrations: Supabase (Postgres) and a managed OpenAI endpoint. n8n pulls work with <code className="rounded bg-muted px-1">FOR UPDATE SKIP LOCKED</code>; the app never calls n8n.
          </p>
        </CardContent>
      </Card>

      {/* Live queue */}
      <Card className="gap-0" data-tour="live-queue">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
            <Activity className="size-3.5 text-primary" />
            Live queue
          </CardTitle>
          <p className="text-xs text-muted-foreground">QUEUED and DISPATCHED jobs from the last 24h first, with their n8n execution ID. Refreshes every 5 seconds.</p>
        </CardHeader>
        <CardContent className="pt-2">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Workflow jobs</div>
              <div className="max-h-64 overflow-auto rounded-md border">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur">
                    <TableRow>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Type</TableHead>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Status</TableHead>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">n8n execution</TableHead>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.jobs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="h-16 text-center text-xs text-muted-foreground">No jobs queued.</TableCell>
                      </TableRow>
                    ) : (
                      data.jobs.map((j) => (
                        <TableRow key={j.job_id} className="h-9">
                          <TableCell className="py-1.5 font-mono text-xs">{j.job_type}</TableCell>
                          <TableCell className="py-1.5">
                            <Badge variant={statusTone(j.status)}>{j.status}</Badge>
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-xs text-muted-foreground">{j.dispatched_execution_id ?? "—"}</TableCell>
                          <TableCell className="py-1.5 font-mono text-xs tabnum">{j.created_at}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Experiment requests</div>
              <div className="max-h-64 overflow-auto rounded-md border">
                <Table>
                  <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur">
                    <TableRow>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Request</TableHead>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Status</TableHead>
                      <TableHead className="h-9 text-[11px] uppercase tracking-wide">Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.requests.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="h-16 text-center text-xs text-muted-foreground">No requests.</TableCell>
                      </TableRow>
                    ) : (
                      data.requests.map((rq) => (
                        <TableRow key={rq.request_id} className="h-9">
                          <TableCell className="max-w-[260px] truncate py-1.5 text-xs">{rq.request_text ?? rq.request_id.slice(0, 8)}</TableCell>
                          <TableCell className="py-1.5">
                            <Badge variant={statusTone(rq.status)}>{rq.status.replaceAll("_", " ")}</Badge>
                          </TableCell>
                          <TableCell className="py-1.5 font-mono text-xs tabnum">{rq.created_at}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Event timeline */}
      <Card className="gap-0">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold">Event timeline</CardTitle>
            <p className="text-xs text-muted-foreground">Last 50 audit events, append only.</p>
          </div>
          <ToggleGroup type="single" size="sm" variant="outline" value={filter} onValueChange={(v) => setFilter(v || "ALL")}>
            <ToggleGroupItem value="ALL" className="h-7 px-2 text-xs">All</ToggleGroupItem>
            <ToggleGroupItem value="AFI_01" className="h-7 px-2 text-xs">01</ToggleGroupItem>
            <ToggleGroupItem value="AFI_02" className="h-7 px-2 text-xs">02</ToggleGroupItem>
            <ToggleGroupItem value="AFI_03" className="h-7 px-2 text-xs">03</ToggleGroupItem>
            <ToggleGroupItem value="AFI_04" className="h-7 px-2 text-xs">04</ToggleGroupItem>
          </ToggleGroup>
        </CardHeader>
        <CardContent className="pt-2">
          <div className="max-h-96 overflow-auto rounded-md border">
            <Table>
              <TableHeader className="sticky top-0 bg-muted/95 backdrop-blur">
                <TableRow>
                  <TableHead className="h-9 text-[11px] uppercase tracking-wide">Event</TableHead>
                  <TableHead className="h-9 text-[11px] uppercase tracking-wide">Entity</TableHead>
                  <TableHead className="h-9 text-[11px] uppercase tracking-wide">Actor</TableHead>
                  <TableHead className="h-9 text-[11px] uppercase tracking-wide">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((e) => (
                  <TableRow key={e.event_id} className="h-9">
                    <TableCell className="py-1.5"><Badge variant="secondary">{e.event_type}</Badge></TableCell>
                    <TableCell className="py-1.5 font-mono text-xs">{e.entity_type}:{String(e.entity_id).slice(0, 14)}</TableCell>
                    <TableCell className="py-1.5 text-xs">{e.actor}</TableCell>
                    <TableCell className="py-1.5 font-mono text-xs tabnum">{e.occurred_at}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {data.unmappedTypes.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Event types not mapped to a workflow (prompt-registry governance actions): {data.unmappedTypes.join(", ")}.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
