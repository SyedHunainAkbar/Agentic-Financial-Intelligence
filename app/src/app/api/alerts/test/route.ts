import { NextResponse } from "next/server";
import { sendAlertEmails } from "@/lib/alerts";
import { requirePasscode, dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// "Send test alert email" button: emails the newest open, un-emailed alert.
// Passcode protected (write action); reuses the same send logic as the cron.
export async function POST(req: Request) {
  const denied = requirePasscode(req);
  if (denied) return denied;
  try {
    const result = await sendAlertEmails(true);
    return NextResponse.json(result);
  } catch (e) {
    return dbError(e);
  }
}
