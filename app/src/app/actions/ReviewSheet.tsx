"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ExternalLink, Gavel, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { post } from "@/lib/client";
import { cn } from "@/lib/utils";

type Decision = "APPROVE" | "REVISE" | "REJECT" | "ESCALATE";
const REASON_CODES = ["WEAK_EVIDENCE", "UNSUPPORTED_CLAIM", "NOT_ACTIONABLE", "OUT_OF_SCOPE", "POLICY_CONCERN", "NEEDS_MORE_DATA", "OTHER"];

type Action = {
  action_id: string;
  finding: string;
  hypothesis: string;
  recommended_action: string;
  evidence: string[];
  control_checks: any;
  route: string;
  prompt_version: string;
};

function Control({ ok, label, detail, note }: { ok: boolean; label: string; detail?: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="flex items-center gap-2">
          {detail && <span className="font-mono text-xs">{detail}</span>}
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
      {note && <p className="text-[11px] leading-snug text-muted-foreground">{note}</p>}
    </div>
  );
}

export function ReviewSheet({ action, n8nLink }: { action: Action; n8nLink: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState<string>("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);

  const c = action.control_checks ?? {};
  const needsReason = decision !== null && decision !== "APPROVE";

  async function submit() {
    if (!decision) return;
    if (needsReason && (!reason || !comment.trim())) {
      setMsg({ text: "A reason code and comment are required for non-approvals.", err: true });
      return;
    }
    setBusy(true);
    setMsg(null);
    const r = await post("/api/reviews", {
      action_id: action.action_id,
      decision,
      reason_code: needsReason ? reason : null,
      comment,
      reviewer: "web reviewer",
    });
    setBusy(false);
    if (r.ok) {
      toast.success(`Decision recorded: ${decision}`, { description: "The database applied it to the proposal." });
      setOpen(false);
      setDecision(null);
      setReason("");
      setComment("");
      router.refresh();
    } else {
      setMsg({ text: r.data.error ?? "Failed to record decision.", err: true });
      toast.error("Could not record the decision", { description: r.data.error ?? "Failed" });
    }
  }

  const decisions: { value: Decision; label: string; variant: "default" | "outline" | "destructive" }[] = [
    { value: "APPROVE", label: "Approve", variant: "default" },
    { value: "REVISE", label: "Revise", variant: "outline" },
    { value: "REJECT", label: "Reject", variant: "destructive" },
    { value: "ESCALATE", label: "Escalate", variant: "destructive" },
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm" className="gap-1.5" data-tour="review">
          <Gavel className="size-3.5" />
          Review
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Human review</SheetTitle>
          <SheetDescription>
            Route {action.route.replaceAll("_", " ")} · prompt {action.prompt_version}. Decision authority is human only.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-4">
          <div className="space-y-2 text-sm">
            <p><b>Finding.</b> {action.finding}</p>
            <p><b>Hypothesis.</b> {action.hypothesis}</p>
            <p><b>Recommended action.</b> {action.recommended_action}</p>
          </div>

          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Evidence IDs</div>
            <div className="flex flex-wrap gap-1.5">
              {(action.evidence ?? []).length ? (
                action.evidence.map((id) => (
                  <Badge key={id} variant="secondary" className="font-mono text-xs">{id}</Badge>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">None cited.</span>
              )}
            </div>
          </div>

          <div className="rounded-md border bg-muted/40 p-3">
            <div className="mb-2 text-sm font-semibold">Control checks</div>
            <div className="flex flex-col gap-1.5">
              <Control
                ok={!!c.fidelity_passed}
                label="Numeric fidelity"
                detail={c.unsupported_numbers?.length ? c.unsupported_numbers.join(", ") : undefined}
                note={!c.fidelity_passed ? "Flagged tokens are checked literally against the evidence pack; p-value thresholds and dates can be false positives. A reviewer judges." : undefined}
              />
              <Control ok={!c.unknown_ids?.length} label="Citations (known IDs)" detail={c.unknown_ids?.length ? c.unknown_ids.join(", ") : undefined} />
              <Control ok={!c.authority_violation} label="Authority (within bounds)" />
            </div>
          </div>

          <div className="rounded-md border p-3">
            <div className="mb-2 text-sm font-semibold">Decision</div>
            <div className="flex flex-wrap gap-2">
              {decisions.map((d) => (
                <Button
                  key={d.value}
                  size="sm"
                  variant={decision === d.value ? d.variant : "outline"}
                  onClick={() => setDecision(d.value)}
                  className={cn(decision === d.value && d.value === "APPROVE" && "bg-good text-good-foreground hover:bg-good/90")}
                >
                  {d.label}
                </Button>
              ))}
            </div>

            <div className="mt-3 grid gap-3">
              <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                Reason code {needsReason ? <span className="text-destructive">(required)</span> : "(optional for approve)"}
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select a reason code" />
                  </SelectTrigger>
                  <SelectContent>
                    {REASON_CODES.map((rc) => (
                      <SelectItem key={rc} value={rc}>{rc.replaceAll("_", " ")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                Comment {needsReason ? <span className="text-destructive">(required)</span> : ""}
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value.slice(0, 1000))}
                  rows={3}
                  placeholder="What the reviewer concluded…"
                  className="w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              </label>
            </div>

            {msg && (
              <div className={cn("mt-3 rounded-md border-l-2 px-3 py-1.5 text-xs", msg.err ? "border-l-destructive bg-destructive/10 text-destructive" : "border-l-good bg-good/10 text-good")}>
                {msg.text}
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2">
              <Button onClick={submit} disabled={!decision || busy}>
                {busy ? "Recording…" : "Submit decision"}
              </Button>
              {n8nLink && (
                <a href={n8nLink} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  Open in n8n form <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
