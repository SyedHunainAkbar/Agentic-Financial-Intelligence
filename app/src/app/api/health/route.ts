import { NextResponse } from "next/server";
import { getSystemHealth } from "@/lib/queries";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Public read-only health snapshot: database latency, last event per workflow,
// last monitor run, pg_cron present, email/AI configured, and the commit SHA.
export async function GET() {
  try {
    const health = await getSystemHealth();
    return NextResponse.json({ status: "ok", ...health });
  } catch (e) {
    return dbError(e);
  }
}
