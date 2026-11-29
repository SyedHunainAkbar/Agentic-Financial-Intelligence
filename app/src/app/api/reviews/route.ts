import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { requirePasscode, dbError, clean } from "@/lib/guard";

export const dynamic = "force-dynamic";

const DECISIONS = ["APPROVE", "REVISE", "REJECT", "ESCALATE"];
const REASON_CODES = ["WEAK_EVIDENCE", "UNSUPPORTED_CLAIM", "NOT_ACTIONABLE", "OUT_OF_SCOPE", "POLICY_CONCERN", "NEEDS_MORE_DATA", "OTHER"];

// In-app human review. Inserts into afi.action_reviews with review_channel =
// 'web_app'. The database trigger applies the decision to the proposal.
export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const actionId = clean(body?.action_id, 60);
  const decision = clean(body?.decision, 20);
  const reasonCode = body?.reason_code ? clean(body.reason_code, 40) : null;
  const comment = clean(body?.comment, 1000);
  const reviewer = clean(body?.reviewer, 80) || "web reviewer";

  if (!actionId) return NextResponse.json({ error: "action_id is required." }, { status: 400 });
  if (!DECISIONS.includes(decision)) return NextResponse.json({ error: "decision must be APPROVE, REVISE, REJECT or ESCALATE." }, { status: 400 });
  if (decision !== "APPROVE" && !reasonCode) return NextResponse.json({ error: "A reason code is required for non-approvals." }, { status: 400 });
  if (reasonCode && !REASON_CODES.includes(reasonCode)) return NextResponse.json({ error: "Invalid reason code." }, { status: 400 });
  if (decision !== "APPROVE" && !comment) return NextResponse.json({ error: "A comment is required for non-approvals." }, { status: 400 });

  try {
    await q(
      `insert into afi.action_reviews (action_id, reviewer, decision, comment, review_channel, reason_code)
       values ($1, $2, $3, $4, 'web_app', $5)`,
      [actionId, reviewer, decision, comment || null, reasonCode]
    );
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    const msg = e?.message ?? "";
    // Migration 012 relaxes the review_channel check and RLS policy to allow
    // web_app; until it is applied, surface a clear message instead of a 500.
    if (/review_channel|row-level security|policy/i.test(msg)) {
      return NextResponse.json({ error: "In-app review is not provisioned yet (apply migration 012)." }, { status: 503 });
    }
    return dbError(e);
  }
}
