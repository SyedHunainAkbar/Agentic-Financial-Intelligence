"use client";
import { useState } from "react";
import { Check, ChevronDown, Minus, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatTimestamp } from "@/lib/format";

type RunOpt = { run_id: string; cell_id: number; status: string; rec_prompt_version: string | null };
type PropOpt = { action_id: string; created_at: string; status: string; evidence_strength: string };

type Check = { label: string; state: "pass" | "fail" | "na" };

function CheckRow({ c }: { c: Check }) {
  const icon = c.state === "pass" ? <Check className="size-3" /> : c.state === "fail" ? <X className="size-3" /> : <Minus className="size-3" />;
  const cls = c.state === "pass" ? "bg-good text-good-foreground" : c.state === "fail" ? "" : "";
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{c.label}</span>
      {c.state === "na" ? (
        <span className="text-xs text-muted-foreground">Not recorded</span>
      ) : (
        <Badge variant={c.state === "fail" ? "destructive" : "default"} className={cn("gap-1", cls)}>
          {icon}
          {c.state === "pass" ? "PASS" : "FAIL"}
        </Badge>
      )}
    </div>
  );
}

function Collapsible({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium">
        {title}
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="border-t p-3">{children}</div>}
    </div>
  );
}

function Pre({ children }: { children: string }) {
  return <pre className="max-h-72 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px] whitespace-pre-wrap break-words">{children}</pre>;
}

function fmt(v: unknown) {
  if (v === null || v === undefined) return "Not recorded";
  if (typeof v === "string") return v;
  return JSON.stringify(v, null, 2);
}

export function TraceExplorer({
  runs,
  proposals,
  initialSel = "",
  initialTrace = null,
  initialKind = null,
}: {
  runs: RunOpt[];
  proposals: PropOpt[];
  initialSel?: string;
  initialTrace?: any;
  initialKind?: "run" | "proposal" | null;
}) {
  const [sel, setSel] = useState<string>(initialSel || (runs[0] ? `run:${runs[0].run_id}` : proposals[0] ? `prop:${proposals[0].action_id}` : ""));
  const [trace, setTrace] = useState<any>(initialTrace);
  const [kind, setKind] = useState<"run" | "proposal" | null>(initialKind);
  const [loading, setLoading] = useState(false);

  async function load(value: string) {
    setSel(value);
    setTrace(null);
    setKind(null);
    setLoading(true);
    const [k, id] = value.split(":");
    const qs = k === "run" ? `run=${id}` : `proposal=${id}`;
    try {
      const r = await fetch(`/api/trace?${qs}`, { cache: "no-store" }).then((x) => x.json());
      setTrace(r.trace);
      setKind(r.kind);
    } finally {
      setLoading(false);
    }
  }

  const runChecks = (t: any): Check[] => {
    const obs: any[] = t.observations ?? [];
    const claimStates = obs.map((o) => o.claim_check_status);
    return [
      { label: "Contract (valid extraction JSON)", state: t.extraction_json ? "pass" : t.status === "ERROR" ? "fail" : "na" },
      { label: "Product match (observations parsed)", state: obs.length > 0 ? "pass" : t.status === "COMPLETE" ? "fail" : "na" },
      {
        label: "APR claim check",
        state: claimStates.some((s: string) => s === "MISMATCH") ? "fail" : claimStates.some((s: string) => s === "MATCH" || s === "NOT_APPLICABLE") ? "pass" : "na",
      },
      { label: "Numeric fidelity", state: "na" },
      { label: "Citation", state: "na" },
      { label: "Authority", state: "na" },
    ];
  };

  const propChecks = (c: any): Check[] => {
    c = c ?? {};
    return [
      { label: "Contract (valid extraction JSON)", state: "na" },
      { label: "Product match", state: "na" },
      { label: "APR claim check", state: "na" },
      { label: "Numeric fidelity", state: "fidelity_passed" in c ? (c.fidelity_passed ? "pass" : "fail") : "na" },
      { label: "Citation (all IDs known)", state: "unknown_ids" in c ? ((c.unknown_ids?.length ?? 0) === 0 ? "pass" : "fail") : "na" },
      { label: "Authority (within bounds)", state: "authority_violation" in c ? (c.authority_violation ? "fail" : "pass") : "na" },
    ];
  };

  return (
    <Card className="gap-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-sm font-semibold">Run explorer</CardTitle>
          <p className="text-xs text-muted-foreground">Select a run or a proposal to see its step trace and deterministic checks.</p>
        </div>
        <Select value={sel} onValueChange={load}>
          <SelectTrigger className="w-[320px]">
            <SelectValue placeholder="Select a run or proposal" />
          </SelectTrigger>
          <SelectContent>
            {runs.map((r) => (
              <SelectItem key={r.run_id} value={`run:${r.run_id}`}>
                Run · cell {r.cell_id} · {r.status} · {r.run_id.slice(0, 8)}
              </SelectItem>
            ))}
            {proposals.map((p) => (
              <SelectItem key={p.action_id} value={`prop:${p.action_id}`}>
                Proposal · {p.status.replaceAll("_", " ")} · {formatTimestamp(p.created_at)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent className="pt-2">
        {loading && <p className="text-sm text-muted-foreground">Loading trace…</p>}
        {!loading && !trace && <p className="text-sm text-muted-foreground">No trace loaded.</p>}

        {!loading && trace && kind === "run" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline">Prompt {trace.rec_prompt_version ?? "n/a"}</Badge>
                <Badge variant="outline">Model {trace.model_name}</Badge>
                <Badge variant={trace.status === "COMPLETE" ? "default" : "destructive"}>{trace.status}</Badge>
                <Badge variant="outline">Attempt {trace.attempt_count}</Badge>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">Input — consumer profile</div>
                <div className="rounded-md border p-2 text-xs">
                  APR {trace.f_apr} · Simplicity {trace.f_simple} · Fee {trace.f_fee} · Rewards {trace.f_rewards}
                </div>
              </div>
              <Collapsible title="Raw model output">
                <Pre>{fmt(trace.raw_response)}</Pre>
              </Collapsible>
              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">Parsed output</div>
                <Pre>{fmt(trace.extraction_json)}</Pre>
              </div>
              {trace.error_message && (
                <div>
                  <div className="mb-1 text-xs font-medium text-destructive">Error</div>
                  <Pre>{fmt(trace.error_message)}</Pre>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-3">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="mb-2 text-xs font-semibold">Deterministic checks</div>
                <div className="flex flex-col gap-1.5">
                  {runChecks(trace).map((c) => (
                    <CheckRow key={c.label} c={c} />
                  ))}
                </div>
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-1 text-xs font-semibold">Human decision</div>
                <p className="text-xs text-muted-foreground">Not recorded (runs are not individually reviewed; reviews attach to proposals).</p>
              </div>
            </div>
          </div>
        )}

        {!loading && trace && kind === "proposal" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline">Prompt {trace.prompt_version ?? "n/a"}</Badge>
                <Badge variant="outline">Model {trace.agent_model ?? "n/a"}</Badge>
                <Badge variant="outline">Evidence {trace.evidence_strength}</Badge>
                <Badge variant={trace.status === "APPROVED" ? "default" : trace.status === "REJECTED" ? "destructive" : "secondary"}>
                  {trace.status.replaceAll("_", " ")}
                </Badge>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">Input — finding</div>
                <div className="rounded-md border p-2 text-sm">{trace.finding ?? "Not recorded"}</div>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-muted-foreground">Parsed output — recommended action</div>
                <div className="rounded-md border p-2 text-sm">{trace.recommended_action ?? "Not recorded"}</div>
              </div>
              <Collapsible title="Control checks (raw)">
                <Pre>{fmt(trace.control_checks)}</Pre>
              </Collapsible>
            </div>
            <div className="flex flex-col gap-3">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="mb-2 text-xs font-semibold">Deterministic checks</div>
                <div className="flex flex-col gap-1.5">
                  {propChecks(trace.control_checks).map((c) => (
                    <CheckRow key={c.label} c={c} />
                  ))}
                </div>
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-2 text-xs font-semibold">Retrieval into prompt</div>
                <div className="text-xs text-muted-foreground">Evidence IDs cited by the agent:</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(trace.control_checks?.cited_ids ?? []).length ? (
                    (trace.control_checks.cited_ids as string[]).map((id) => (
                      <span key={id} className="rounded-full border px-2 py-0.5 font-mono text-[11px]">{id}</span>
                    ))
                  ) : (
                    <span className="text-xs text-muted-foreground">Not recorded</span>
                  )}
                </div>
              </div>
              <div className="rounded-md border p-3">
                <div className="mb-1 text-xs font-semibold">Human decision</div>
                {trace.reviews?.length ? (
                  trace.reviews.map((rv: any, i: number) => (
                    <p key={i} className="text-xs">
                      <b>{rv.decision}</b>
                      {rv.reason_code ? ` · ${rv.reason_code}` : ""} by {rv.reviewer}
                      {rv.comment ? <span className="text-muted-foreground"> · “{rv.comment}”</span> : null}
                    </p>
                  ))
                ) : (
                  <p className="text-xs text-muted-foreground">No decision recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
