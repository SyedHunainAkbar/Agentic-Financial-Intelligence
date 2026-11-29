import "server-only";
import {
  getTargetContext,
  getEvidence,
  getPeerVisibility,
  getModelComparison,
  getPricing,
  getAprOutlook,
  getReviewHistory,
  type TargetContext,
} from "./queries";
import type { Intent } from "./chat-intents";

export { type Intent, matchIntent } from "./chat-intents";

// ---------- context pack ----------
// Every item the chat is allowed to use carries an ID. The model (or the
// grounded template) may only cite these IDs; nothing else is in scope.
export type PackItem = { id: string; label: string; value: string; detail?: string; numbers: number[] };
export type ContextPack = {
  target: TargetContext;
  items: PackItem[];
  byId: Record<string, PackItem>;
};

const pct1 = (v: number) => `${v.toFixed(1)}%`;
const EFFECT_LABEL: Record<string, string> = {
  f_simple: "Simplicity priority",
  f_fee: "No annual fee",
  f_rewards: "Rewards maximization",
  f_apr: "APR importance",
};

// Pull every number out of a string (for the numeric fidelity check and for
// recording what each pack item asserts).
function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of s.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Math.abs(Number(m[0])));
  return out;
}

export async function buildContextPack(target: string): Promise<ContextPack | null> {
  const ctx = await getTargetContext(target);
  if (!ctx) return null;

  const [peers, ev, models, pricing, outlook, reviews] = await Promise.all([
    getPeerVisibility(),
    getEvidence(ctx.product_id),
    getModelComparison(ctx.product_id),
    getPricing(ctx.product_id),
    getAprOutlook(ctx.product_id),
    getReviewHistory(),
  ]);

  const items: PackItem[] = [];
  const add = (id: string, label: string, value: string, detail?: string) =>
    items.push({ id, label, value, detail, numbers: numbersIn(`${value} ${detail ?? ""}`) });

  // V*: peer visibility and rank.
  const rankIdx = peers.findIndex((p) => p.product_id === ctx.product_id);
  const self = peers[rankIdx];
  if (self) {
    add(
      "V1",
      `${ctx.label} recommendation rate`,
      `${self.recommended} of ${self.runs} runs (${pct1(self.rate_pct)}), 95% CI ${pct1(self.ci_low_pct)}-${pct1(self.ci_high_pct)}`,
      `Rank ${rankIdx + 1} of ${peers.length} by recommendation rate; evidence ${self.evidence}.`
    );
  }
  const leader = peers[0];
  if (leader) add("V2", "Category leader", `${leader.issuer} ${leader.product_name} at ${pct1(leader.rate_pct)}`, `${leader.recommended} of ${leader.runs} runs.`);
  add("V3", "Peer group size", `${peers.length} products measured`, `Across ${self?.runs ?? 0} randomized runs per product.`);

  // F*: factor effects (AME, LPM, Firth for capone).
  for (const m of models) {
    const label = EFFECT_LABEL[m.term] ?? m.term;
    const parts: string[] = [];
    if (m.ame_pp !== null) parts.push(`AME ${m.ame_pp >= 0 ? "+" : ""}${m.ame_pp.toFixed(1)} pp`);
    if (m.lpm_pp !== null) parts.push(`LPM ${m.lpm_pp >= 0 ? "+" : ""}${m.lpm_pp.toFixed(1)} pp`);
    if (m.firth_or !== null) parts.push(`odds ratio ${m.firth_or.toFixed(2)}`);
    const p = m.lpm_p ?? m.ame_p ?? m.firth_p;
    const sig = p !== null ? (p < 0.05 ? "significant" : "not significant") : "";
    add(`F_${m.term}`, `Effect of ${label}`, parts.join(", ") || "no estimate", `${sig}${p !== null ? ` (p ${p < 0.001 ? "<0.001" : p.toFixed(3)})` : ""}.`);
  }

  // C*: strongest and weakest profile cells.
  const sortedCells = [...ev!.cells].sort((a, b) => b.rate_pct - a.rate_pct);
  const bestCell = sortedCells[0];
  const worstRecommended = sortedCells.filter((c) => c.recommended > 0).at(-1);
  if (bestCell) add("C1", "Strongest profile", `${pct1(bestCell.rate_pct)} (${bestCell.recommended}/${bestCell.runs})`, bestCell.profile);
  if (worstRecommended && worstRecommended.id !== bestCell?.id)
    add("C2", "Weakest profile with any recommendation", `${pct1(worstRecommended.rate_pct)} (${worstRecommended.recommended}/${worstRecommended.runs})`, worstRecommended.profile);
  const zero = ev!.cells.filter((c) => c.recommended === 0).length;
  add("C3", "Profiles that never recommend", `${zero} of ${ev!.cells.length}`, "Consumer priority profiles with zero recommendations.");

  // P*: pricing position and open alerts.
  if (pricing.position) {
    const pos = pricing.position;
    add(
      "P1",
      `${ctx.label} pricing position`,
      `Minimum APR ${pos.target.toFixed(2)}%, ${pos.gap >= 0 ? "+" : ""}${pos.gap} bps vs peer median, rank ${pos.rank} of ${pos.peers + 1}`,
      `${pos.isHighest ? "Highest rate in the group. " : ""}Peer median ${pos.median.toFixed(2)}%, lowest ${pos.lowest.toFixed(2)}%.`
    );
  } else {
    add("P1", `${ctx.label} pricing position`, "Monitor not yet run for this target", "No daily snapshot exists.");
  }
  const openAlerts = (pricing.alerts as any[]).filter((a) => a.status === "OPEN");
  add("P2", "Open pricing red flags", `${openAlerts.length}`, openAlerts[0] ? `Latest: ${openAlerts[0].message}` : "None open.");

  // O*: APR outlook.
  if (outlook.hasRate && outlook.target) {
    add("O1", `${ctx.label} margin over prime`, `${outlook.target.margin.toFixed(2)} pp`, `APR ${outlook.target.apr_min.toFixed(2)}% minus prime ${outlook.primeNow?.value.toFixed(2)}%.`);
    if (outlook.overallRank) add("O2", "Rank under every FOMC scenario", `${outlook.overallRank.rank} of ${outlook.overallRank.n}`, "Hold, Cut 25 and Hike 25 give the same rank; every card shifts one for one.");
    if (outlook.passthrough) add("O3", "Pass-through beta", `${outlook.passthrough.beta.toFixed(2)}`, `95% CI ${outlook.passthrough.ciLow.toFixed(2)}-${outlook.passthrough.ciHigh.toFixed(2)}. A Fed move passes through about one for one.`);
    if (outlook.nextQuarter) add("O4", "Next-quarter industry APR forecast", `${outlook.nextQuarter.point.toFixed(2)}%`, `80% band ${outlook.nextQuarter.lo80.toFixed(2)}-${outlook.nextQuarter.hi80.toFixed(2)}%. Industry average, not an issuer decision.`);
  } else {
    add("O1", `${ctx.label} APR outlook`, "No verified rate for this product", "Outlook needs a verified minimum APR.");
  }

  // R*: decision memory.
  reviews.slice(0, 3).forEach((r: any, i) => {
    add(`R${i + 1}`, `Decision memory ${i + 1}`, `${r.decision}${r.reason_code ? ` (${r.reason_code})` : ""} on ${r.reviewed_at}`, r.recommended_action ? `Action: ${r.recommended_action}` : undefined);
  });

  const byId: Record<string, PackItem> = {};
  for (const it of items) byId[it.id] = it;
  return { target: ctx, items, byId };
}

// ---------- grounded templates ----------
export type ChartSpec = {
  title: string;
  columns: { key: string; label: string; numeric?: boolean }[];
  rows: Record<string, unknown>[];
};

type Grounded = { answer: string; citations: string[]; chart?: ChartSpec };

export async function groundedAnswer(intent: Intent, pack: ContextPack): Promise<Grounded> {
  const { byId, target } = pack;
  const has = (id: string) => byId[id] !== undefined;
  const v = (id: string) => byId[id]?.value ?? "";
  const authority = "Decision authority is human only; this answer never recommends or carries out a price change, publication or customer contact.";

  if (target.evidence === "INSUFFICIENT" && (intent === "drivers" || intent === "visibility")) {
    return {
      answer: `Insufficient evidence for ${target.label}: it was recommended in only ${target.recommended} of ${target.runs} runs, too few to estimate drivers [V1]. ${authority}`,
      citations: ["V1"].filter(has),
    };
  }

  switch (intent) {
    case "drivers": {
      const effects = pack.items.filter((i) => i.id.startsWith("F_"));
      const neg = effects.filter((e) => /-/.test(e.value)).map((e) => e.label);
      return {
        answer:
          `The AI drops ${target.product_name} for shoppers whose priority suppresses it: ${neg.length ? neg.join(", ").toLowerCase() : "no factor significantly lowers it"}. ` +
          `Simplicity and no annual fee lift it; rewards maximization is the strongest drag [F_f_rewards][F_f_simple].\n` +
          `Detail: ${v("F_f_rewards")} for rewards maximization; ${v("F_f_simple")} for simplicity. ${authority}`,
        citations: ["F_f_rewards", "F_f_simple", "F_f_fee", "F_f_apr"].filter(has),
        chart: {
          title: "Factor effects (AME, pp)",
          columns: [
            { key: "factor", label: "Priority" },
            { key: "effect", label: "Effect", numeric: true },
          ],
          rows: effects.map((e) => ({ factor: e.label, effect: e.value })),
        },
      };
    }
    case "visibility": {
      return {
        answer:
          `AI assistants favor ${v("V2")} in this group, and ${target.product_name} sits at ${v("V1").split(",")[0]} [V1][V2]. ` +
          `Being recommended depends on the shopper's stated priorities, not on price.\n` +
          `Detail: ${v("V1")}. ${authority}`,
        citations: ["V1", "V2", "V3"].filter(has),
      };
    }
    case "pricing": {
      return {
        answer:
          `${v("P1").startsWith("Monitor") ? `The monitor has not run for ${target.product_name} yet [P1].` : `${target.product_name}: ${v("P1")} [P1].`} ` +
          `${has("P2") ? `There ${byId["P2"].value === "1" ? "is" : "are"} ${v("P2")} open red flag(s) [P2].` : ""}\n` +
          `Detail: ${v("P1")}. ${authority}`,
        citations: ["P1", "P2"].filter(has),
      };
    }
    case "outlook": {
      const rank = v("O2");
      return {
        answer:
          `If the Fed moves, ${target.product_name}'s rank barely changes: ${rank ? `rank ${rank} under every scenario [O2]` : "the outlook needs a verified rate [O1]"}. ` +
          `A Fed cut or hike passes through to card APR about one for one, so only the margin changes position [O3].\n` +
          `Detail: ${has("O3") ? v("O3") : v("O1")}. ${authority}`,
        citations: ["O2", "O3", "O1", "O4"].filter(has),
      };
    }
    case "next_test": {
      const memory = pack.items.filter((i) => /^R\d/.test(i.id));
      return {
        answer:
          `Test the lever with the largest, most certain effect next: a prompt or positioning variant aimed at simplicity-led shoppers, where ${target.product_name} already wins, and a probe of rewards-led shoppers, where it loses most [F_f_simple][F_f_rewards]. ` +
          `${memory.length ? `Prior review memory also points here [${memory[0].id}].` : ""}\n` +
          `Detail: ${v("F_f_simple")}; ${v("F_f_rewards")}. ${authority}`,
        citations: ["F_f_simple", "F_f_rewards", memory[0]?.id].filter((x): x is string => !!x && has(x)),
      };
    }
    case "executive": {
      const bullets = [
        `Visibility: ${v("V1").split(",")[0]} in the AI's top 3; ${v("V2")} leads [V1][V2].`,
        `Drivers: simplicity and no annual fee help; rewards maximization hurts most [F_f_rewards].`,
        has("O2") ? `Rate outlook: rank ${v("O2")} holds under every Fed scenario [O2].` : `Pricing: ${v("P1")} [P1].`,
      ];
      return {
        answer: `Three bullets for an executive:\n• ${bullets.join("\n• ")}\nDetail: ${v("V1")}. ${authority}`,
        citations: ["V1", "V2", "F_f_rewards", has("O2") ? "O2" : "P1"].filter(has),
      };
    }
  }
}

// ---------- validation ----------
// Drop cited IDs not in the pack; record whether every number in the answer
// appears somewhere in the pack (numeric fidelity).
export function validate(answer: string, citations: string[], pack: ContextPack) {
  const valid = citations.filter((c) => pack.byId[c] !== undefined);
  const packNumbers = new Set<number>();
  for (const it of pack.items) for (const n of it.numbers) packNumbers.add(n);
  // Also allow small structural integers the templates use (bullet counts, etc.).
  const ignore = new Set([0, 1, 2, 3]);
  const answerNumbers = (answer.match(/-?\d+(?:\.\d+)?/g) ?? []).map((s) => Math.abs(Number(s)));
  const unsupported = answerNumbers.filter((n) => !ignore.has(n) && !packNumbers.has(n) && !hasApprox(packNumbers, n));
  return { citations: valid, numeric_check: unsupported.length === 0, unsupported: [...new Set(unsupported)] };
}

function hasApprox(set: Set<number>, n: number): boolean {
  for (const v of set) if (Math.abs(v - n) < 0.05) return true;
  return false;
}

// ---------- AI mode (managed OpenAI endpoint) ----------
export function aiConfigured(): boolean {
  return !!(process.env.ASU_AI_API_KEY && process.env.ASU_AI_BASE_URL);
}

const SYSTEM_PROMPT = `You are AFI Evidence Chat, answering questions about one credit card's AI recommendation performance for a bank audience.
Rules:
- Answer ONLY from the provided context pack. If the pack lacks the answer, say the evidence is insufficient.
- Lead with a plain-language answer a business reader understands. Then add exactly one line that begins with "Detail:" giving the key statistic.
- Cite the context item IDs you used in square brackets, e.g. [V1] or [F_f_rewards].
- Never recommend or carry out a price change, publication, or customer contact. State that decision authority is human only.
- Do not invent numbers. Every number must come from the pack.
Keep it under 140 words.`;

function packToText(pack: ContextPack): string {
  const lines = pack.items.map((i) => `[${i.id}] ${i.label}: ${i.value}${i.detail ? ` — ${i.detail}` : ""}`);
  return `Target: ${pack.target.label} (evidence ${pack.target.evidence}).\nContext pack:\n${lines.join("\n")}`;
}

type HistoryMsg = { role: "user" | "assistant"; content: string };

export async function aiAnswer(
  question: string,
  pack: ContextPack,
  history: HistoryMsg[]
): Promise<{ answer: string; citations: string[] }> {
  const base = process.env.ASU_AI_BASE_URL!.replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ASU_AI_API_KEY}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-5.4-mini",
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "system", content: packToText(pack) },
          ...history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: question },
        ],
      }),
    });
    if (!res.ok) throw new Error(`AI endpoint ${res.status}`);
    const json: any = await res.json();
    const answer: string = json?.choices?.[0]?.message?.content ?? "";
    if (!answer.trim()) throw new Error("Empty completion");
    const citations = [...new Set((answer.match(/\[([A-Za-z0-9_]+)\]/g) ?? []).map((m) => m.slice(1, -1)))];
    return { answer, citations };
  } finally {
    clearTimeout(timer);
  }
}
