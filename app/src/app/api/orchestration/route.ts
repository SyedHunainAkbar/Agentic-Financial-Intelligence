import { NextResponse } from "next/server";
import { getOrchestration } from "@/lib/queries";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Read-only orchestration state for the live queue + timeline poll.
export async function GET() {
  try {
    const data = await getOrchestration();
    return NextResponse.json(data);
  } catch (e) {
    return dbError(e);
  }
}
