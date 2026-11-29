import "server-only";
import { createHash } from "crypto";
import { q } from "./db";
import { decideBudget, costUsd as costUsdPure, type Tier, type BudgetDecision } from "./budget-rules";

// AI budget enforcement, backed by afi.ai_usage so it works across stateless
// serverless instances (in-memory counters do not survive between invocations).
// Public visitors: 5 AI answers per hour per IP, 60 per day globally. A valid
// passcode raises the hourly cap to 40. Once spent, callers answer in Grounded
// mode with a notice. The budget thresholds live in the pure budget-rules module.

export type { Tier, BudgetDecision } from "./budget-rules";
export type Outcome = "AI" | "FALLBACK" | "BUDGET";

export function hashIp(ip: string): string {
  const salt = process.env.CRON_SECRET ?? "afi";
  return createHash("sha256").update(`${ip}:${salt}`).digest("hex");
}

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0].trim() : "") || req.headers.get("x-real-ip") || "local";
}

export function costUsd(promptTokens: number, completionTokens: number): number {
  return costUsdPure(promptTokens, completionTokens);
}

// Check whether an AI attempt is within budget. Counts only rows that actually
// spent the model (outcome 'AI'); FALLBACK and BUDGET rows do not consume quota.
export async function checkBudget(ipHash: string, tier: Tier): Promise<BudgetDecision> {
  try {
    const rows = await q<{ hourly_ip: string; daily_global: string }>(
      `select
         (select count(*) from afi.ai_usage where outcome = 'AI' and ip_hash = $1 and created_at > now() - interval '1 hour') as hourly_ip,
         (select count(*) from afi.ai_usage where outcome = 'AI' and created_at > now() - interval '1 day') as daily_global`,
      [ipHash]
    );
    return decideBudget({
      hourlyIp: Number(rows[0]?.hourly_ip ?? 0),
      dailyGlobal: Number(rows[0]?.daily_global ?? 0),
      tier,
    });
  } catch {
    // If the ledger is unavailable, fail closed to Grounded so we never spend
    // the model without being able to account for it.
    return { allowed: false, tier, reason: "AI usage ledger unavailable; answering in Grounded mode." };
  }
}

export type RecordUsage = {
  ipHash: string;
  tier: Tier;
  model?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  latencyMs?: number | null;
  outcome: Outcome;
  target?: string | null;
  mode?: string | null;
};

// Insert one row per AI attempt. Best effort: a ledger write failure must not
// break the answer, so it is swallowed.
export async function recordUsage(u: RecordUsage): Promise<void> {
  try {
    await q(
      `insert into afi.ai_usage (ip_hash, tier, model, prompt_tokens, completion_tokens, total_tokens, latency_ms, outcome, target, mode)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        u.ipHash, u.tier, u.model ?? null,
        u.promptTokens ?? null, u.completionTokens ?? null, u.totalTokens ?? null,
        u.latencyMs ?? null, u.outcome, u.target ?? null, u.mode ?? null,
      ]
    );
  } catch {
    // ignore
  }
}

// Economics card: aggregate usage for /economics.
export async function getAiUsageSummary(): Promise<{
  answers: number; aiAnswers: number; fallbacks: number; budgetBlocked: number;
  totalTokens: number; costUsd: number; fallbackRate: number;
} | null> {
  try {
    const rows = await q<any>(
      `select
         count(*) filter (where outcome in ('AI','FALLBACK'))::int as answers,
         count(*) filter (where outcome = 'AI')::int as ai_answers,
         count(*) filter (where outcome = 'FALLBACK')::int as fallbacks,
         count(*) filter (where outcome = 'BUDGET')::int as budget_blocked,
         coalesce(sum(prompt_tokens) filter (where outcome = 'AI'),0)::bigint as prompt_tokens,
         coalesce(sum(completion_tokens) filter (where outcome = 'AI'),0)::bigint as completion_tokens
       from afi.ai_usage`,
      []
    );
    const r = rows[0];
    if (!r) return null;
    const answers = Number(r.answers);
    const aiAnswers = Number(r.ai_answers);
    const fallbacks = Number(r.fallbacks);
    const prompt = Number(r.prompt_tokens);
    const completion = Number(r.completion_tokens);
    return {
      answers,
      aiAnswers,
      fallbacks,
      budgetBlocked: Number(r.budget_blocked),
      totalTokens: prompt + completion,
      costUsd: costUsd(prompt, completion),
      fallbackRate: answers ? fallbacks / answers : 0,
    };
  } catch {
    return null;
  }
}
