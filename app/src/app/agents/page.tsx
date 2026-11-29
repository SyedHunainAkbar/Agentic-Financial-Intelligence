import type { Metadata } from "next";
import { getAgentSummary, getTraceOptions, getDecisionMemory, getRunTrace, getProposalTrace } from "@/lib/queries";
import { safe } from "@/components/Setup";
import { ErrorState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { dataAsOfNow } from "@/lib/meta";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TraceExplorer } from "./TraceExplorer";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AFI · Agent Trace" };

const pct = (v: number | null) => (v === null ? "Not recorded" : `${(v * 100).toFixed(1)}%`);

function AgentCard({
  title,
  a,
}: {
  title: string;
  a: { model: string; prompt_version: string | null; runs: number; success_rate: number | null; avg_tokens: number | null; avg_tokens_note?: string; pass_rate: number | null; pass_label: string };
}) {
  return (
    <Card className="gap-0">
      <CardHeader className="pb-0">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
          <dt className="text-muted-foreground">Model</dt>
          <dd className="font-mono">{a.model}</dd>
          <dt className="text-muted-foreground">Active prompt</dt>
          <dd>{a.prompt_version ? <Badge variant="outline" className="text-primary">{a.prompt_version}</Badge> : "Not recorded"}</dd>
          <dt className="text-muted-foreground">Runs</dt>
          <dd className="font-mono tabnum">{a.runs.toLocaleString()}</dd>
          <dt className="text-muted-foreground">Success rate</dt>
          <dd className="font-mono tabnum">{pct(a.success_rate)}</dd>
          <dt className="text-muted-foreground">Avg tokens</dt>
          <dd className={a.avg_tokens === null ? "text-muted-foreground" : "font-mono tabnum"}>
            {a.avg_tokens === null ? (a.avg_tokens_note ?? "Not recorded") : a.avg_tokens.toLocaleString()}
          </dd>
          <dt className="text-muted-foreground">{a.pass_label}</dt>
          <dd className="font-mono tabnum">{pct(a.pass_rate)}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

export default async function AgentsPage() {
  const r = await safe(() => Promise.all([getAgentSummary(), getTraceOptions(), getDecisionMemory()]));
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [summary, options, memory] = r.data;

  // Resolve the first trace on the server so the client never fetches a
  // relative URL during render (which throws ERR_INVALID_URL in Node).
  const firstRun = options.runs[0];
  const firstProp = options.proposals[0];
  const initialSel = firstRun ? `run:${firstRun.run_id}` : firstProp ? `prop:${firstProp.action_id}` : "";
  const initial = await safe(async () => {
    if (firstRun) return { kind: "run" as const, trace: await getRunTrace(firstRun.run_id) };
    if (firstProp) return { kind: "proposal" as const, trace: await getProposalTrace(firstProp.action_id) };
    return null;
  });
  const initialTrace = initial.data?.trace ?? null;
  const initialKind = initial.data?.kind ?? null;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Operate" }, { label: "Agent Trace" }]}
        title="Agent trace"
        soWhat="Three model agents run inside a harness of deterministic checks and human authority. Inspect any run or proposal end to end: input, raw output, parsed output, every check, and the human decision."
        dataAsOf={dataAsOfNow()}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <AgentCard title="Recommendation Agent" a={summary.recommendation} />
        <AgentCard title="Extractor" a={summary.extractor} />
        <AgentCard title="Strategic Action Agent" a={summary.strategic} />
      </div>

      <div className="mt-4">
        <TraceExplorer
          runs={options.runs}
          proposals={options.proposals}
          initialSel={initialSel}
          initialTrace={initialTrace}
          initialKind={initialKind}
        />
      </div>

      <div className="mt-4">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Decision memory available to the Strategic Action Agent</CardTitle>
            <p className="text-xs text-muted-foreground">
              Past human decisions (R*) retrieved into the proposal prompt so the agent learns from prior reviews. Each proposal records which IDs it cited.
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            {memory.length === 0 ? (
              <p className="text-sm text-muted-foreground">No review history recorded yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {memory.map((m: any, i: number) => (
                  <li key={i} className="flex items-start gap-2 rounded-md border p-2 text-sm">
                    <span className="mt-0.5 font-mono text-[11px] text-primary">R{i + 1}</span>
                    <span>
                      <b>{m.decision}</b>
                      {m.reason_code ? ` · ${m.reason_code}` : ""} <span className="text-muted-foreground">({m.reviewed_at}, prompt {m.prompt_version ?? "n/a"})</span>
                      {m.recommended_action ? <span className="block text-xs text-muted-foreground">{m.recommended_action}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
