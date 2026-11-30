import { NextResponse } from "next/server";
import { dbError } from "@/lib/guard";
import { buildContextPack, aiConfigured, validate, defaultModel } from "@/lib/chat";
import { DEFAULT_TARGET } from "@/lib/queries";
import { matchLibraryIntent } from "@/lib/grounded-intents";
import { groundedAnswer } from "@/lib/grounded";
import { runAgent } from "@/lib/agent/loop";
import { runTool, TOOL_SCHEMAS } from "@/lib/agent/tools";
import { makeModelClient } from "@/lib/agent/client";
import { retrieve, ragMode } from "@/lib/rag";
import { checkBudget, recordUsage, hashIp, clientIp, costUsd, type Tier } from "@/lib/ai-usage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function passcodeOk(req: Request): boolean {
  const expected = process.env.AFI_DEMO_PASSCODE ?? "";
  const got = req.headers.get("x-afi-passcode") ?? "";
  return !!expected && got === expected;
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const question = String(body?.question ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 1000);
  const target = String(body?.target ?? DEFAULT_TARGET).trim() || DEFAULT_TARGET;
  const requestedMode = body?.mode === "ai" ? "ai" : "grounded";

  if (!question) return NextResponse.json({ error: "Ask a question." }, { status: 400 });

  const tier: Tier = passcodeOk(req) ? "passcode" : "public";
  const ipHash = hashIp(clientIp(req));

  try {
    const pack = await buildContextPack(target);
    if (!pack) return NextResponse.json({ error: "Unknown target." }, { status: 404 });

    const intent = matchLibraryIntent(question);

    // Grounded answer + its Agent steps are always computed: it is the chart
    // source, the AI fallback, and the "verified grounded answer" when a
    // safeguard trips.
    const grounded = await groundedAnswer(intent, target);
    // Validate the grounded answer against the context pack plus the tool rows
    // it was composed from (e.g. O3 pass-through beta), so cited tool IDs resolve.
    const groundedPack = {
      ...pack,
      items: [...pack.items, ...grounded.rows],
      byId: { ...pack.byId, ...Object.fromEntries(grounded.rows.map((r) => [r.id, r])) },
    };
    const groundedCheck = validate(grounded.answer, grounded.citations, groundedPack as any);

    // Retrieval for the Sources drawer (both modes show it).
    let sources: { id: string; title: string; source: string; score: number; bm25Rank: number; vecRank: number | null }[] = [];
    let retrievalMode: "lexical" | "hybrid" = ragMode();
    try {
      const r = await retrieve(question);
      retrievalMode = r.mode;
      sources = r.docs.map((d) => ({ id: d.doc.id, title: d.doc.title, source: d.doc.source, score: +d.score.toFixed(4), bm25Rank: d.bm25Rank, vecRank: d.vecRank }));
    } catch {
      sources = [];
    }

    const base = {
      intent,
      tier,
      model: defaultModel(),
      chart: grounded.chart ?? undefined,
      sources,
      retrieval_mode: retrievalMode,
      show_review_queue: intent === "authority",
    };

    // --- Grounded mode requested, or AI not configured: deterministic answer ---
    if (requestedMode !== "ai" || !aiConfigured()) {
      await recordUsage({ ipHash, tier, outcome: "FALLBACK", target, mode: "Grounded" });
      return NextResponse.json({
        ...base,
        answer: grounded.answer,
        mode: "Grounded",
        agent_status: "Verified",
        citations: groundedCheck.citations,
        numeric_check: groundedCheck.numeric_check,
        unsupported: groundedCheck.unsupported,
        steps: grounded.steps,
        pack: (groundedPack.items as any[]).filter((it: any) => groundedCheck.citations.includes(it.id)).map(({ id, label, value, detail }) => ({ id, label, value, detail })),
      });
    }

    // --- AI mode: enforce budget first ---
    const budget = await checkBudget(ipHash, tier);
    if (!budget.allowed) {
      await recordUsage({ ipHash, tier, outcome: "BUDGET", target, mode: "Grounded" });
      return NextResponse.json({
        ...base,
        answer: grounded.answer,
        mode: "Grounded",
        agent_status: "Verified",
        notice: budget.reason,
        citations: groundedCheck.citations,
        numeric_check: groundedCheck.numeric_check,
        unsupported: groundedCheck.unsupported,
        steps: grounded.steps,
        pack: (groundedPack.items as any[]).filter((it: any) => groundedCheck.citations.includes(it.id)).map(({ id, label, value, detail }) => ({ id, label, value, detail })),
      });
    }

    // --- AI agent loop with safeguards ---
    const started = Date.now();
    try {
      const client = makeModelClient();
      const agent = await runAgent(question, target, client, runTool, TOOL_SCHEMAS);
      const latencyMs = Date.now() - started;

      // Validate against the pack plus the tool rows the agent gathered.
      const toolPack = {
        ...pack,
        items: [...pack.items, ...agent.rows],
        byId: { ...pack.byId, ...Object.fromEntries(agent.rows.map((r) => [r.id, r])) },
      };
      const check = validate(agent.answer, agent.citations, toolPack as any);
      const uncited = agent.answer.trim() && check.citations.length === 0;

      const usage = agent.usage;
      const promptTokens = usage?.prompt_tokens ?? 0;
      const completionTokens = usage?.completion_tokens ?? 0;
      const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;

      // Safeguard: empty, uncited, or failed numeric check -> grounded fallback,
      // but keep the AI answer collapsed as "verified grounded answer" context.
      if (!agent.answer.trim() || uncited) {
        await recordUsage({ ipHash, tier, model: defaultModel(), promptTokens, completionTokens, totalTokens, latencyMs, outcome: "FALLBACK", target, mode: "Grounded" });
        return NextResponse.json({
          ...base,
          answer: grounded.answer,
          mode: "Grounded",
          agent_status: "Fell back",
          notice: "The AI answer was empty or uncited; showing the verified grounded answer.",
          citations: groundedCheck.citations,
          numeric_check: groundedCheck.numeric_check,
          unsupported: groundedCheck.unsupported,
          steps: agent.steps.length ? agent.steps : grounded.steps,
          latency_ms: latencyMs,
          tokens: totalTokens,
          cost_usd: +costUsd(promptTokens, completionTokens).toFixed(5),
          pack: (groundedPack.items as any[]).filter((it: any) => groundedCheck.citations.includes(it.id)).map(({ id, label, value, detail }) => ({ id, label, value, detail })),
        });
      }

      // AI answer accepted (numeric check may still be false -> "Check numbers").
      await recordUsage({ ipHash, tier, model: defaultModel(), promptTokens, completionTokens, totalTokens, latencyMs, outcome: "AI", target, mode: "AI" });
      return NextResponse.json({
        ...base,
        answer: agent.answer,
        mode: "AI",
        agent_status: check.numeric_check ? "Verified" : "Fell back",
        citations: check.citations,
        numeric_check: check.numeric_check,
        unsupported: check.unsupported,
        steps: agent.steps,
        latency_ms: latencyMs,
        tokens: totalTokens,
        cost_usd: +costUsd(promptTokens, completionTokens).toFixed(5),
        // When the numeric check fails, the client shows a "Check numbers" badge
        // and a collapsed verified grounded answer.
        verified_grounded: check.numeric_check ? undefined : grounded.answer,
        rows: [...pack.items, ...agent.rows].filter((it) => check.citations.includes(it.id)).map(({ id, label, value, detail }: any) => ({ id, label, value, detail })),
        pack: [...pack.items, ...agent.rows].filter((it) => check.citations.includes(it.id)).map(({ id, label, value, detail }: any) => ({ id, label, value, detail })),
      });
    } catch {
      // Timeout or endpoint error: grounded fallback.
      const latencyMs = Date.now() - started;
      await recordUsage({ ipHash, tier, model: defaultModel(), latencyMs, outcome: "FALLBACK", target, mode: "Grounded" });
      return NextResponse.json({
        ...base,
        answer: grounded.answer,
        mode: "Grounded",
        agent_status: "Fell back",
        notice: "The AI call timed out or failed; showing the verified grounded answer.",
        citations: groundedCheck.citations,
        numeric_check: groundedCheck.numeric_check,
        unsupported: groundedCheck.unsupported,
        steps: grounded.steps,
        latency_ms: latencyMs,
        pack: (groundedPack.items as any[]).filter((it: any) => groundedCheck.citations.includes(it.id)).map(({ id, label, value, detail }) => ({ id, label, value, detail })),
      });
    }
  } catch (e) {
    return dbError(e);
  }
}
