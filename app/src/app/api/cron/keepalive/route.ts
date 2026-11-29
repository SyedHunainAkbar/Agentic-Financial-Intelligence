import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Daily keepalive so the free Supabase project does not pause from inactivity.
// Protected by CRON_SECRET (Vercel sends it as a Bearer token).
function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const rows = await q<{ now: string }>("select now() as now");
    return NextResponse.json({ ok: true, db_time: rows[0]?.now });
  } catch (e) {
    return dbError(e);
  }
}
