import type { Metadata } from "next";
import { getActions, getEvidence, DEFAULT_TARGET } from "@/lib/queries";
import { PRIMARY_EXPERIMENT } from "@/lib/db";
import { tabTitle } from "@/lib/page-target";
import { formatTimestamp } from "@/lib/format";
import JobButton from "@/components/JobButton";
import { safe } from "@/components/Setup";
import { ErrorState } from "@/components/States";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PageHeader } from "@/components/PageHeader";
import { FeedbackTable } from "./FeedbackTable";
import { ReviewSheet } from "./ReviewSheet";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Check, X, Landmark } from "lucide-react";

export const dynamic = "force-dynamic";

// Actions and human review exist only for the governed case study target.
const CASE_STUDY_PRODUCT = "Capital One Quicksilver";

export const metadata: Metadata = { title: tabTitle("Actions", CASE_STUDY_PRODUCT) };

function reviewLink(url: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const base = new URL(process.env.N8N_PUBLIC_URL ?? "http://localhost:5678");
    u.protocol = base.protocol;
    u.host = base.host;
    return u.toString();
  } catch {
    return null;
  }
}

const statusVariant: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING_REVIEW: "secondary",
  APPROVED: "default",
  REVISION_REQUESTED: "outline",
  REJECTED: "destructive",
  ESCALATED: "destructive",
};

function ControlRow({ ok, label, detail, note }: { ok: boolean; label: string; detail?: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="flex items-center gap-2">
          {detail}
          {ok ? (
            <Badge className="gap-1 bg-good text-good-foreground">
              <Check className="size-3" />
              pass
            </Badge>
          ) : (
            <Badge variant="destructive" className="gap-1">
              <X className="size-3" />
              fail
            </Badge>
          )}
        </span>
      </div>
      {note}
    </div>
  );
}

export default async function ActionsPage() {
  const r = await safe(() => Promise.all([getActions(), getEvidence(DEFAULT_TARGET)]));
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const [{ actions, metrics }, ev] = r.data;

  const evIndex = new Map<string, string>();
  ev?.cells.forEach((c) => evIndex.set(c.id, `${c.profile}: ${c.recommended}/${c.runs} (${c.rate_pct}%)`));
  ev?.effects.forEach((e) => evIndex.set(e.id, `${e.term}: AME ${e.avg_marginal_effect_pp ?? "n/a"} pp, p ${e.p_value}`));
  (ev?.pricing as any[] | undefined)?.forEach((p) => evIndex.set(p.id, `${p.product}: ${p.purchase_apr_min}% to ${p.purchase_apr_max}%`));
  if (ev) evIndex.set("E1", `Overall: ${ev.overall.recommended}/${ev.overall.runs} (${ev.overall.rate_pct}%)`);

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Operate" }, { label: "Actions" }, { label: CASE_STUDY_PRODUCT }]}
        title="The agent proposes. Deterministic controls check it. A person decides."
        soWhat="Code verifies that every number the agent wrote exists in the evidence pack, every cited ID is real, and the action stays inside its authority. Only then does a reviewer see it, and non approvals must carry a reason code that feeds the next proposal."
        actions={<JobButton type="PROPOSE_ACTION" experimentId={PRIMARY_EXPERIMENT} label="Generate a new proposal" />}
      />
      <AutoRefresh />

      <div className="mb-4 flex items-center gap-2 rounded-md border-l-2 border-l-primary bg-primary/10 px-3 py-2 text-sm">
        <Landmark className="size-4 shrink-0 text-primary" />
        <span>
          <b>Governed case study: Capital One Quicksilver.</b> Proposals and human review run only for the case-study target, regardless of the selected product.
        </span>
      </div>

      <div className="flex flex-col gap-4">
        {actions.length === 0 && (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No proposals yet.</div>
        )}
        {actions.map((a: any) => {
          const c = a.control_checks ?? {};
          const link = a.status === "PENDING_REVIEW" ? reviewLink(a.review_url) : null;
          return (
            <Card key={a.action_id} className="gap-0">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={statusVariant[a.status] ?? "outline"}>{a.status.replaceAll("_", " ")}</Badge>
                  <Badge variant={a.route === "HUMAN_REVIEW" ? "outline" : "destructive"} className={a.route === "HUMAN_REVIEW" ? "text-primary" : ""}>
                    Route: {a.route.replaceAll("_", " ")}
                  </Badge>
                  <Badge variant={a.evidence_strength === "HIGH" ? "outline" : a.evidence_strength === "EXCEPTION" ? "destructive" : "secondary"} className={a.evidence_strength === "HIGH" ? "text-primary" : ""}>
                    Evidence {a.evidence_strength}
                  </Badge>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatTimestamp(a.created_at)} · prompt {a.prompt_version}
                </span>
              </CardHeader>
              <CardContent className="pt-2">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.65fr_1fr]">
                  <div className="flex flex-col gap-2 text-sm">
                    <p>
                      <b>Finding.</b> {a.finding}
                    </p>
                    <p>
                      <b>Proposed action.</b> {a.recommended_action}
                    </p>
                    <p className="text-muted-foreground">
                      <b>Hypothesis.</b> {a.hypothesis}
                    </p>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-muted-foreground">Primary metric</span>
                        <br />
                        {a.primary_metric}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Guardrail metric</span>
                        <br />
                        {a.guardrail_metric}
                      </div>
                    </div>
                    <p className="text-muted-foreground">
                      <b>Risk.</b> {a.risk}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="rounded-md border bg-muted/40 p-3">
                      <h3 className="text-sm font-semibold">Deterministic controls</h3>
                      <div className="mt-2 flex flex-col gap-1.5">
                        <ControlRow
                          ok={!!c.fidelity_passed}
                          label="Numeric fidelity"
                          detail={c.unsupported_numbers?.length ? <span className="font-mono text-xs">{c.unsupported_numbers.join(", ")}</span> : null}
                          note={
                            !c.fidelity_passed ? (
                              <p className="text-[11px] leading-snug text-muted-foreground">
                                Flagged tokens are checked literally against the evidence pack; p-value thresholds and dates can be false positives. A reviewer judges.
                              </p>
                            ) : null
                          }
                        />
                        <ControlRow
                          ok={!c.unknown_ids?.length}
                          label="Citations"
                          detail={c.unknown_ids?.length ? <span className="font-mono text-xs">{c.unknown_ids.join(", ")}</span> : null}
                        />
                        <ControlRow ok={!c.authority_violation} label="Authority" />
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Agent confidence</span>
                          <span>
                            {a.confidence ?? "n/a"} <span className="text-xs text-muted-foreground">(not used for routing)</span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(a.evidence ?? []).map((id: string) => (
                        <Tooltip key={id}>
                          <TooltipTrigger asChild>
                            <Badge variant="secondary" className="font-mono text-xs">
                              {id}
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent>{evIndex.get(id) ?? "Not in current pack"}</TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                    {a.status === "PENDING_REVIEW" && (
                      <ReviewSheet
                        action={{
                          action_id: a.action_id,
                          finding: a.finding,
                          hypothesis: a.hypothesis,
                          recommended_action: a.recommended_action,
                          evidence: a.evidence ?? [],
                          control_checks: a.control_checks ?? {},
                          route: a.route,
                          prompt_version: a.prompt_version,
                        }}
                        n8nLink={link}
                      />
                    )}
                  </div>
                </div>

                {a.reviews?.length > 0 && (
                  <>
                    <Separator className="my-3" />
                    <div className="flex flex-col gap-1">
                      {a.reviews.map((rv: any, i: number) => (
                        <p key={i} className="text-sm">
                          <b>{rv.decision}</b>
                          {rv.reason_code ? ` · ${rv.reason_code}` : ""} by {rv.reviewer} · {formatTimestamp(rv.at)}
                          {rv.comment ? <span className="text-muted-foreground"> · “{rv.comment}”</span> : null}
                        </p>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-5">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Feedback loop</CardTitle>
            <p className="text-xs text-muted-foreground">Capture → Aggregate → Retrieve → Improve → Retest</p>
          </CardHeader>
          <CardContent className="pt-2">
            <FeedbackTable data={metrics} />
            <p className="mt-3 text-xs text-muted-foreground">
              Recent reviews are injected into the next evidence pack as decision memory. Prompt changes require a person to approve a new version; the workflow
              cannot edit its own instructions.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
