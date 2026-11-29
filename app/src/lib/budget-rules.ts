// Pure budget rules, no server-only, so they unit-test with tsx. The DB-backed
// checkBudget in ai-usage.ts delegates the decision to decideBudget.

export type Tier = "public" | "passcode";

export const PUBLIC_HOURLY = 5;
export const PASSCODE_HOURLY = 40;
export const GLOBAL_DAILY = 60;

const IN_PRICE = 0.2; // USD per million input tokens
const OUT_PRICE = 1.25; // USD per million output tokens

export function costUsd(promptTokens: number, completionTokens: number): number {
  return (promptTokens / 1_000_000) * IN_PRICE + (completionTokens / 1_000_000) * OUT_PRICE;
}

export type BudgetInputs = { hourlyIp: number; dailyGlobal: number; tier: Tier };
export type BudgetDecision = { allowed: boolean; reason?: string; tier: Tier };

export function decideBudget({ hourlyIp, dailyGlobal, tier }: BudgetInputs): BudgetDecision {
  const hourlyCap = tier === "passcode" ? PASSCODE_HOURLY : PUBLIC_HOURLY;
  if (dailyGlobal >= GLOBAL_DAILY) {
    return { allowed: false, tier, reason: `Daily AI demo budget reached (${GLOBAL_DAILY} answers). Answering in Grounded mode.` };
  }
  if (hourlyIp >= hourlyCap) {
    return { allowed: false, tier, reason: `Hourly AI budget reached (${hourlyCap} answers). Answering in Grounded mode.` };
  }
  return { allowed: true, tier };
}
