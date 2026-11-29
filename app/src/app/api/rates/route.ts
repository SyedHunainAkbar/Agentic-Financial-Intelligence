import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { requirePasscode, dbError, clean } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Record a verified competitor rate change. afi.submit_rate_change enforces a
// source URL, plausible values and no future dates, and writes an audit event.
export async function POST(req: Request) {
  const denied = requirePasscode(req); if (denied) return denied;
  try {
    const b = await req.json();
    const rows = await q<any>(`select * from afi.submit_rate_change($1, $2::date, $3, $4, $5, $6)`,
      [clean(b.product_id, 60), clean(b.observation_date, 10), Number(b.apr_min), b.apr_max === "" || b.apr_max == null ? null : Number(b.apr_max),
       clean(b.source_url, 400), clean(b.submitted_by, 60) || "web_app"]);
    return NextResponse.json({ recorded: rows[0] }, { status: 201 });
  } catch (e) { return dbError(e); }
}
