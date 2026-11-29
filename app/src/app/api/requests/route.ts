import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { q } from "@/lib/db";
import { getRequests } from "@/lib/queries";
import { requirePasscode, dbError, clean } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try { return NextResponse.json({ requests: await getRequests() }); }
  catch (e) { return dbError(e); }
}

// Submit a request to the AFI 01 queue. The app never calls n8n: AFI 01 polls
// afi.experiment_requests and its deterministic gate decides PROCEED, CLARIFY or REJECT.
export async function POST(req: Request) {
  const denied = requirePasscode(req); if (denied) return denied;
  try {
    const body = await req.json();
    const text = clean(body.request_text);
    const model = clean(body.model_name, 40) || "gpt-5.4-nano";
    const runs = Math.round(Number(body.runs_per_cell ?? 5));
    if (text.length < 3) return NextResponse.json({ error: "Describe what you want to learn." }, { status: 400 });
    if (!Number.isFinite(runs) || runs < 1 || runs > 30) return NextResponse.json({ error: "Runs per profile must be 1 to 30." }, { status: 400 });
    const rows = await q<any>(
      `insert into afi.experiment_requests (idempotency_key, requested_by, request_text, target_product_id, runs_per_cell, model_name, template_version)
       values ($1, $2, $3, 'capone_quicksilver', $4, $5, 'v1') returning request_id, status, created_at`,
      [`app_${randomUUID()}`, clean(body.requested_by, 60) || "web_app", text, runs, model]);
    return NextResponse.json({ request: rows[0] }, { status: 201 });
  } catch (e) { return dbError(e); }
}
