import "server-only";
import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { DbNotConfigured } from "./db";

// Every write in the UI needs the demo passcode. Reads are public by design:
// the data is non sensitive research output, and recruiters can browse freely.
export function requirePasscode(req: Request): NextResponse | null {
  const expected = process.env.AFI_DEMO_PASSCODE ?? "";
  const got = req.headers.get("x-afi-passcode") ?? "";
  if (!expected) return NextResponse.json({ error: "Writes are disabled on this deployment (no passcode configured)." }, { status: 403 });
  const a = Buffer.from(got), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Passcode required for write actions." }, { status: 401 });
  }
  return null;
}

export function dbError(e: unknown) {
  if (e instanceof DbNotConfigured) return NextResponse.json({ error: e.message }, { status: 503 });
  const msg = e instanceof Error ? e.message : "Unexpected error";
  // Database exceptions raised by afi functions are intentional, user facing guardrail messages.
  return NextResponse.json({ error: msg.replace(/^error:\s*/i, "") }, { status: 400 });
}

export const clean = (s: unknown, max = 600) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
