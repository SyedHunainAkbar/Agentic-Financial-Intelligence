import { NextResponse } from "next/server";
import { getTargets } from "@/lib/targets";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Read-only list of switchable targets for the top-bar command palette.
export async function GET() {
  try {
    const targets = await getTargets();
    return NextResponse.json({ targets });
  } catch (e) {
    return dbError(e);
  }
}
