import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { requirePasscode, dbError, clean } from "@/lib/guard";

export const dynamic = "force-dynamic";
const TYPES = new Set(["RUN_BATCH", "PROPOSE_ACTION", "PRICING_MONITOR"]);

// Queue work for AFI 02 (RUN_BATCH), AFI 03 (PROPOSE_ACTION) or AFI 04 (PRICING_MONITOR).
// n8n claims jobs atomically from afi.workflow_jobs.
export async function POST(req: Request) {
  const denied = requirePasscode(req); if (denied) return denied;
  try {
    const body = await req.json();
    const type = clean(body.job_type, 30);
    if (!TYPES.has(type)) return NextResponse.json({ error: "Unknown job type." }, { status: 400 });
    const params: Record<string, unknown> = {};
    if (body.experiment_id) params.experiment_id = clean(body.experiment_id, 60);
    if (type === "RUN_BATCH") params.batch_cap = Math.min(Math.max(1, Math.round(Number(body.batch_cap ?? 3))), 10);
    const rows = await q<any>(
      `insert into afi.workflow_jobs (job_type, params, requested_by) values ($1, $2, $3) returning job_id, job_type, status, created_at`,
      [type, JSON.stringify(params), clean(body.requested_by, 60) || "web_app"]);
    return NextResponse.json({ job: rows[0] }, { status: 201 });
  } catch (e) { return dbError(e); }
}
