import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { requirePasscode, dbError, clean } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Thumbs up/down on a chat answer. Writes to afi.chat_feedback (migration 011).
export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rating = Number(body?.rating);
  if (rating !== 1 && rating !== -1) return NextResponse.json({ error: "rating must be 1 or -1." }, { status: 400 });

  try {
    await q(
      `insert into afi.chat_feedback (target, question, mode, rating, numeric_check)
       values ($1, $2, $3, $4, $5)`,
      [clean(body?.target, 80), clean(body?.question, 1000), clean(body?.mode, 20), rating, body?.numeric_check === true]
    );
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    // Migration 011 may not be applied yet; surface a clear message, not a 500.
    if (/relation .*chat_feedback.* does not exist/i.test(e?.message ?? "")) {
      return NextResponse.json({ error: "Feedback storage is not provisioned yet (apply migration 011)." }, { status: 503 });
    }
    return dbError(e);
  }
}
