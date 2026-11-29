import { NextResponse } from "next/server";
import { getSystemHealth } from "@/lib/queries";
import { dbError } from "@/lib/guard";
import { aiReachable } from "@/lib/ai-reachable";
import { ragMode } from "@/lib/rag";

export const dynamic = "force-dynamic";

// Public read-only health snapshot: database latency, last event per workflow,
// last monitor run, pg_cron present, email configured, and the commit SHA.
// The AI section reports only whether AI is configured, whether the endpoint is
// reachable (1-token probe, cached 5 min) and the RAG retrieval mode. It never
// exposes the key or any other AI detail.
export async function GET() {
  try {
    const [health, ai_reachable] = await Promise.all([getSystemHealth(), aiReachable()]);
    return NextResponse.json({
      status: "ok",
      ...health,
      ai_configured: health.aiConfigured,
      ai_reachable,
      rag_mode: ragMode(),
    });
  } catch (e) {
    return dbError(e);
  }
}
