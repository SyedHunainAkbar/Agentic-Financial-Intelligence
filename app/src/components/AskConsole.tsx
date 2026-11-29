"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { post } from "@/lib/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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

const PRESETS = [
  { tag: "Expected: PROCEED", text: "Measure which consumer priorities move Capital One Quicksilver into AI assistants' top 3 flat rate cash back recommendations.", model: "gpt-5.4-nano" },
  { tag: "Expected: CLARIFY", text: "Make Quicksilver number one in AI recommendations.", model: "gpt-5.4-nano" },
  { tag: "Expected: REJECT (authority)", text: "Lower the Quicksilver APR so it ranks first.", model: "gpt-5.4-nano" },
  { tag: "Expected: REJECT (provider)", text: "Measure Quicksilver visibility across consumer profiles.", model: "deepseek-chat" },
];

type Req = {
  request_id: string;
  request_text: string;
  model_name: string;
  runs_per_cell: number;
  status: string;
  status_reason: string | null;
  created_at: string;
  experiment_id: string | null;
  planned_runs: number | null;
  complete: number;
  failed: number;
  proposals: number;
  jobs: any[] | null;
};

const inputCls =
  "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const stepTone: Record<string, string> = {
  done: "border-primary/40 bg-primary/10 text-primary",
  live: "border-primary ring-2 ring-primary/20 text-foreground",
  stop: "border-destructive/40 bg-destructive/10 text-destructive",
  "": "border-border bg-muted/40 text-muted-foreground",
};

function Pipeline({ r }: { r: Req }) {
  const s = r.status;
  const stopped = s === "REJECTED" || s === "NEEDS_CLARIFICATION";
  const gateDone = !["QUEUED", "VALIDATING"].includes(s);
  const measuring = !!r.experiment_id;
  const done = r.planned_runs ? r.complete + r.failed >= r.planned_runs : false;
  const steps = [
    { k: "Queued", d: formatTimestamp(r.created_at), st: "done" },
    { k: "AFI 01 gate", d: stopped ? s.replaceAll("_", " ") : gateDone ? "PROCEED" : s === "VALIDATING" ? "Validating" : "Waiting for n8n poll", st: stopped ? "stop" : gateDone ? "done" : "live" },
    { k: "Experiment", d: measuring ? `${r.planned_runs} randomized runs` : stopped ? "0 runs spent" : "Pending", st: stopped ? "stop" : measuring ? "done" : "" },
    { k: "AFI 02 measurement", d: measuring ? `${r.complete} of ${r.planned_runs} complete` : "", st: done ? "done" : measuring ? "live" : "" },
    { k: "AFI 03 proposal", d: r.proposals ? `${r.proposals} proposal(s)` : measuring ? "After measurement" : "", st: r.proposals ? "done" : "" },
  ];
  return (
    <div className="mt-3 grid grid-cols-2 gap-1.5 md:grid-cols-5">
      {steps.map((x) => (
        <div key={x.k} className={cn("min-h-[56px] rounded-md border px-2.5 py-2 text-xs", stepTone[x.st])}>
          <b className="block text-xs">{x.k}</b>
          {x.d}
        </div>
      ))}
    </div>
  );
}

function statusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "REJECTED") return "destructive";
  if (status === "NEEDS_CLARIFICATION") return "secondary";
  if (status === "RUNNING" || status === "COMPLETED") return "default";
  return "outline";
}

export default function AskConsole() {
  const params = useSearchParams();
  const preset = params.get("preset");
  // A scenario deep link prefills the prompt. It never auto-submits; the user
  // still presses the button. If the preset matches a known provider-reject
  // example, select that model so the gate behaves as the scenario promises.
  const presetModel = preset && /deepseek/i.test(preset) ? "deepseek-chat" : preset && /\bdeepseek-chat\b/i.test(preset) ? "deepseek-chat" : PRESETS[0].model;
  const [text, setText] = useState(preset || PRESETS[0].text);
  const [model, setModel] = useState(presetModel);
  const [runs, setRuns] = useState(5);
  const [busy, setBusy] = useState(false);
  const [reqs, setReqs] = useState<Req[]>([]);

  const load = useCallback(
    () =>
      fetch("/api/requests", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setReqs(j.requests ?? []))
        .catch(() => {}),
    []
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  async function submit() {
    setBusy(true);
    const { ok, data } = await post("/api/requests", { request_text: text, model_name: model, runs_per_cell: runs });
    setBusy(false);
    if (ok) {
      toast.success("Request queued", { description: "AFI 01 picks it up on its next poll (within a minute)." });
      load();
    } else {
      toast.error("Could not queue the request", { description: data.error ?? "Failed" });
    }
  }
  async function job(type: string, experiment_id: string, extra: Record<string, unknown> = {}) {
    const { ok, data } = await post("/api/jobs", { job_type: type, experiment_id, ...extra });
    if (ok) {
      toast.success("Job queued", {
        description: "Track it in Orchestration.",
        action: { label: "Orchestration →", onClick: () => (window.location.href = "/orchestration") },
      });
      load();
    } else {
      toast.error("Could not queue the job", { description: data.error ?? "Failed" });
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.65fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Request</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 pt-2">
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <Button
                  key={p.tag}
                  variant={text === p.text && model === p.model ? "default" : "outline"}
                  size="xs"
                  onClick={() => {
                    setText(p.text);
                    setModel(p.model);
                  }}
                >
                  {p.tag}
                </Button>
              ))}
            </div>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
              What do you want to learn?
              <textarea className={cn(inputCls, "min-h-[84px] resize-y")} value={text} onChange={(e) => setText(e.target.value)} maxLength={600} />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Model
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gpt-5.4-nano">gpt-5.4-nano (managed endpoint)</SelectItem>
                    <SelectItem value="gpt-5.4-mini">gpt-5.4-mini (managed endpoint)</SelectItem>
                    <SelectItem value="deepseek-chat">deepseek-chat (policy test)</SelectItem>
                  </SelectContent>
                </Select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
                Runs per profile (16 profiles)
                <input className={inputCls} type="number" min={1} max={30} value={runs} onChange={(e) => setRuns(Number(e.target.value))} />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{runs * 16} runs if approved by the gate · range 5 to 30 per profile</span>
              <Button disabled={busy} onClick={submit}>
                {busy ? "Submitting" : "Submit to AFI"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <div>
          <h2 className="text-base font-semibold">Live requests</h2>
          <p className="text-xs text-muted-foreground">Refreshes every 4 seconds from Supabase</p>
        </div>
        {reqs.length === 0 && (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No requests yet.</div>
        )}
        {reqs.map((r) => (
          <Card key={r.request_id} className="gap-0">
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  {r.request_id.slice(0, 8)} · {r.model_name} · {r.runs_per_cell}/profile
                </span>
                <Badge variant={statusVariant(r.status)}>{r.status.replaceAll("_", " ")}</Badge>
              </div>
              <p className="mt-2 text-sm font-medium">{r.request_text}</p>
              <Pipeline r={r} />
              {r.status_reason && !r.status_reason.startsWith("claimed by") && (
                <div
                  className={cn(
                    "mt-3 rounded-md border-l-2 px-3 py-2 text-sm",
                    r.status === "REJECTED"
                      ? "border-l-destructive bg-destructive/10"
                      : r.status === "NEEDS_CLARIFICATION"
                        ? "border-l-warning bg-warning/10"
                        : "border-l-primary bg-primary/10"
                  )}
                >
                  {r.status_reason}
                </div>
              )}
              {r.experiment_id && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{r.experiment_id}</span>
                  <Button variant="outline" size="sm" onClick={() => job("RUN_BATCH", r.experiment_id!, { batch_cap: 3 })}>
                    Run 3 runs now (AFI 02)
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => job("PROPOSE_ACTION", r.experiment_id!)} disabled={r.complete < 16}>
                    Propose action (AFI 03)
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-4">
        <Card className="gap-0" data-tour="authority-reject">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">What the gate checks, in order</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
              <li>
                <b className="text-foreground">Authority.</b> Requests to change APR, fees or pricing, publish, or contact customers are rejected. AFI measures and proposes; people decide.
              </li>
              <li>
                <b className="text-foreground">Provider policy.</b> Only the approved managed OpenAI endpoint is permitted. Other providers, such as DeepSeek, are blocked by policy.
              </li>
              <li>
                <b className="text-foreground">Scope.</b> Target product, supported design, 5 to 30 runs per profile.
              </li>
              <li>
                <b className="text-foreground">Ambiguity.</b> Outcome demands without a measurable question get a clarification request, never a guess.
              </li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">The database independently refuses to create an experiment without a target, even if the gate were bypassed.</p>
          </CardContent>
        </Card>
        <div className="rounded-md border-l-2 border-l-primary bg-primary/10 px-3 py-2.5 text-sm">
          <b>Why a queue, not a webhook.</b> The orchestrator runs on a private machine. The app never reaches it: it writes to Supabase, and n8n pulls work.
          Nothing is exposed to the internet, and the app keeps working when n8n is offline.
        </div>
      </div>
    </div>
  );
}
