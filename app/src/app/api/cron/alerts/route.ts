import { NextResponse } from "next/server";
import { sendAlertEmails } from "@/lib/alerts";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Daily alert emailer. Protected by CRON_SECRET (Vercel Bearer token).
function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await sendAlertEmails(false);
    return NextResponse.json(result);
  } catch (e) {
    return dbError(e);
  }
}
