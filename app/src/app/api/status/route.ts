import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Lightweight heartbeat used by the header: is the database reachable, and
// has n8n touched the queues recently (a proxy for "orchestrator online")?
export async function GET() {
  try {
    const r = await q<any>(`select now() as db_time,
      (select max(occurred_at) from afi.audit_events where actor = 'n8n') as last_n8n_event,
      (select count(*) from afi.experiment_requests where status = 'QUEUED')::int as queued_requests,
      (select count(*) from afi.workflow_jobs where status = 'QUEUED')::int as queued_jobs`);
    return NextResponse.json(r[0]);
  } catch (e) { return dbError(e); }
}
