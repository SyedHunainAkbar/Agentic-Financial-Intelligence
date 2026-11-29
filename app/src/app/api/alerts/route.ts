import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { requirePasscode, dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = requirePasscode(req); if (denied) return denied;
  try {
    const b = await req.json();
    const status = b.status === "RESOLVED" ? "RESOLVED" : "ACKNOWLEDGED";
    const rows = await q<any>(`update afi.pricing_alerts set status = $2 where alert_id = $1 returning alert_id, status`, [Number(b.alert_id), status]);
    return NextResponse.json({ alert: rows[0] ?? null });
  } catch (e) { return dbError(e); }
}
