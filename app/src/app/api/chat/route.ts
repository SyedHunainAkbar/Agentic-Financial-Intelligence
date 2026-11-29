import { NextResponse } from "next/server";
import { dbError } from "@/lib/guard";
import { buildContextPack, matchIntent, groundedAnswer, aiAnswer, aiConfigured, validate } from "@/lib/chat";
import { DEFAULT_TARGET } from "@/lib/queries";

export const dynamic = "force-dynamic";

// Simple in-memory fixed-window rate limit: 20 requests per hour per IP.
const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 20;
const g = globalThis as unknown as { __afiChatHits?: Map<string, number[]> };
g.__afiChatHits ??= new Map();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (g.__afiChatHits!.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= LIMIT) {
    g.__afiChatHits!.set(ip, hits);
    return true;
  }
  hits.push(now);
  g.__afiChatHits!.set(ip, hits);
  return false;
}

function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0] : "") || req.headers.get("x-real-ip") || "local";
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "Rate limit reached (20 questions per hour). Try again later." }, { status: 429 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const question = String(body?.question ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 1000);
  const target = String(body?.target ?? DEFAULT_TARGET).trim() || DEFAULT_TARGET;
  const history = Array.isArray(body?.history)
    ? body.history
        .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string")
        .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 2000) }))
    : [];

  if (!question) return NextResponse.json({ error: "Ask a question." }, { status: 400 });

  try {
    const pack = await buildContextPack(target);
    if (!pack) return NextResponse.json({ error: "Unknown target." }, { status: 404 });

    // Grounded template is always available as the fallback and the chart source.
    const intent = matchIntent(question);
    const grounded = await groundedAnswer(intent, pack);

    let answer = grounded.answer;
    let citations = grounded.citations;
    let mode: "AI" | "Grounded" = "Grounded";

    if (aiConfigured()) {
      try {
        const ai = await aiAnswer(question, pack, history);
        answer = ai.answer;
        citations = ai.citations;
        mode = "AI";
      } catch {
        // Any error or 15s timeout falls back to the grounded answer already set.
        mode = "Grounded";
      }
    }

    const check = validate(answer, citations, pack);
    const chart = grounded.chart ?? undefined;

    return NextResponse.json({
      answer,
      mode,
      citations: check.citations,
      numeric_check: check.numeric_check,
      unsupported: check.unsupported,
      chart,
      // The resolved items so the client can render citation chips and the sheet
      // without a second round trip. Only pack data, never credentials.
      pack: pack.items.filter((it) => check.citations.includes(it.id)).map(({ id, label, value, detail }) => ({ id, label, value, detail })),
    });
  } catch (e) {
    return dbError(e);
  }
}
