import "server-only";
import { q } from "../db";
import {
  getPeerVisibility,
  getModelComparison,
  getPricing,
  getAprOutlook,
  getReviewHistory,
  getEconomics,
  getTargetContext,
} from "../queries";

// Read-only typed tools the analyst (AI or grounded) may call. Every tool
// returns rows carrying a stable `id` so an answer can cite tool results, and a
// short `summary` for the Agent steps panel. Tools never write.

export type ToolRow = { id: string; label: string; value: string; detail?: string; numbers: number[] };
export type ToolResult = { tool: string; args: Record<string, unknown>; rows: ToolRow[]; rowCount: number; summary: string };

const pct1 = (v: number) => `${v.toFixed(1)}%`;
function nums(...parts: (string | undefined)[]): number[] {
  const out: number[] = [];
  for (const p of parts) if (p) for (const m of p.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Math.abs(Number(m[0])));
  return out;
}
const row = (id: string, label: string, value: string, detail?: string): ToolRow => ({ id, label, value, detail, numbers: nums(value, detail) });

const EFFECT_LABEL: Record<string, string> = {
  f_simple: "Simplicity priority",
  f_fee: "No annual fee",
  f_rewards: "Rewards maximization",
  f_apr: "APR importance",
};

export type ToolName =
  | "search_evidence"
  | "get_peer_visibility"
  | "get_factor_effects"
  | "get_pricing_position"
  | "get_apr_scenarios"
  | "get_rate_passthrough"
  | "get_review_history"
  | "get_control_failures"
  | "get_economics"
  | "draft_action";

// ---- individual tools ----

async function peerVisibility(target: string): Promise<ToolResult> {
  const peers = await getPeerVisibility();
  const idx = peers.findIndex((p) => p.product_id === target);
  const self = peers[idx];
  const leader = peers[0];
  const rows: ToolRow[] = [];
  if (self) rows.push(row("V1", `${self.issuer} ${self.product_name} recommendation rate`, `${self.recommended} of ${self.runs} runs (${pct1(self.rate_pct)}), 95% CI ${pct1(self.ci_low_pct)}-${pct1(self.ci_high_pct)}`, `Rank ${idx + 1} of ${peers.length}; evidence ${self.evidence} (sufficiency rule: 20 or more recommendations).`));
  if (leader) rows.push(row("V2", "Category leader", `${leader.issuer} ${leader.product_name} at ${pct1(leader.rate_pct)}`, `${leader.recommended} of ${leader.runs} runs.`));
  rows.push(row("V3", "Peer group size", `${peers.length} products measured`, `Across ${self?.runs ?? peers[0]?.runs ?? 0} randomized runs each.`));
  // Concentration (HHI) over recommendation share.
  const totalRec = peers.reduce((s, p) => s + p.recommended, 0) || 1;
  const hhi = Math.round(peers.reduce((s, p) => { const sh = (100 * p.recommended) / totalRec; return s + sh * sh; }, 0));
  rows.push(row("V4", "Recommendation concentration (HHI)", `${hhi}`, `Herfindahl index over recommendation share; ${peers.length} cards. Higher means more winner-take-most.`));
  return { tool: "get_peer_visibility", args: { target }, rows, rowCount: rows.length, summary: `${peers.length} peers; leader ${leader ? pct1(leader.rate_pct) : "n/a"}; HHI ${hhi}.` };
}

async function factorEffects(target: string): Promise<ToolResult> {
  const models = await getModelComparison(target);
  const rows: ToolRow[] = [];
  for (const m of models) {
    const label = EFFECT_LABEL[m.term] ?? m.term;
    const parts: string[] = [];
    if (m.ame_pp !== null) parts.push(`AME ${m.ame_pp >= 0 ? "+" : ""}${m.ame_pp.toFixed(1)} pp`);
    if (m.lpm_pp !== null) parts.push(`LPM ${m.lpm_pp >= 0 ? "+" : ""}${m.lpm_pp.toFixed(1)} pp`);
    if (m.firth_or !== null && m.firth_or !== undefined) parts.push(`odds ratio ${m.firth_or.toFixed(2)}`);
    const p = m.lpm_p ?? m.ame_p ?? m.firth_p;
    const sig = p !== null && p !== undefined ? (p < 0.05 ? "significant" : "not significant") : "";
    rows.push(row(`F_${m.term}`, `Effect of ${label}`, parts.join(", ") || "no estimate", `${sig}${p !== null && p !== undefined ? ` (p ${p < 0.001 ? "<0.001" : p.toFixed(3)})` : ""}.`));
  }
  return { tool: "get_factor_effects", args: { target }, rows, rowCount: rows.length, summary: rows.length ? `${rows.length} factor effects.` : "No estimated effects (insufficient evidence)." };
}

async function pricingPosition(target: string): Promise<ToolResult> {
  const pricing = await getPricing(target);
  const rows: ToolRow[] = [];
  if (pricing.position) {
    const p = pricing.position;
    rows.push(row("P1", "Pricing position", `Minimum APR ${p.target.toFixed(2)}%, ${p.gap >= 0 ? "+" : ""}${p.gap} bps vs peer median, rank ${p.rank} of ${p.peers + 1}`, `${p.isHighest ? "Highest rate in the group. " : ""}Peer median ${p.median.toFixed(2)}%, lowest ${p.lowest.toFixed(2)}%.`));
  } else {
    rows.push(row("P1", "Pricing position", "Monitor has not run for this target", "No verified rate on file for this card."));
  }
  const open = (pricing.alerts as any[]).filter((a) => a.status === "OPEN");
  rows.push(row("P2", "Open pricing red flags", `${open.length}`, open[0] ? `Latest: ${open[0].message}` : "None open."));
  return { tool: "get_pricing_position", args: { target }, rows, rowCount: rows.length, summary: `${pricing.position ? `gap ${pricing.position.gap} bps` : "no verified rate"}; ${open.length} open flags.` };
}

async function aprScenarios(target: string): Promise<ToolResult> {
  const o = await getAprOutlook(target);
  const rows: ToolRow[] = [];
  if (o.hasRate && o.target) {
    rows.push(row("O1", "Margin over prime", `${o.target.margin.toFixed(2)} pp`, `APR ${o.target.apr_min.toFixed(2)}% minus prime ${o.primeNow ? o.primeNow.value.toFixed(2) : "n/a"}%.`));
    if (o.overallRank) rows.push(row("O2", "APR rank under every FOMC scenario (1 = highest APR)", `${o.overallRank.rank} of ${o.overallRank.n}`, "Rank by minimum APR, where 1 is the highest rate in the group. Hold, Cut 25 and Hike 25 give the same rank; every card shifts one for one."));
    if (o.nextQuarter) rows.push(row("O4", "Next-quarter industry APR forecast", `${o.nextQuarter.point.toFixed(2)}%`, `80% band ${o.nextQuarter.lo80.toFixed(2)}-${o.nextQuarter.hi80.toFixed(2)}%. Industry average, not an issuer decision.`));
  } else {
    rows.push(row("O1", "APR outlook", "No verified rate for this product", "The outlook needs a verified minimum APR."));
  }
  return { tool: "get_apr_scenarios", args: { target }, rows, rowCount: rows.length, summary: o.hasRate ? `APR rank ${o.overallRank?.rank ?? "n/a"} (1 = highest) across scenarios` : "no verified rate." };
}

async function ratePassthrough(target: string): Promise<ToolResult> {
  const o = await getAprOutlook(target);
  const rows: ToolRow[] = [];
  if (o.passthrough) {
    const pt = o.passthrough;
    rows.push(row("O3", "Pass-through beta", `${pt.beta.toFixed(2)}`, `95% CI ${pt.ciLow.toFixed(2)}-${pt.ciHigh.toFixed(2)} over ${pt.nQuarters} quarters. A Fed move passes through about one for one.`));
    const bt = o.backtest[0];
    if (bt) rows.push(row("O5", "Pass-through backtest", `MAE ${bt.mae.toFixed(2)} pp at horizon ${bt.horizon_q}q`, `Skill vs naive ${bt.skill_vs_naive.toFixed(2)} over ${bt.n_origins} origins; the relationship is stable enough to use.`));
  } else {
    rows.push(row("O3", "Pass-through beta", "Not estimated", "No pass-through estimate available."));
  }
  return { tool: "get_rate_passthrough", args: { target }, rows, rowCount: rows.length, summary: o.passthrough ? `beta ${o.passthrough.beta.toFixed(2)}` : "no estimate." };
}

async function reviewHistory(): Promise<ToolResult> {
  const reviews = await getReviewHistory();
  const rows: ToolRow[] = reviews.slice(0, 5).map((r: any, i: number) =>
    row(`R${i + 1}`, `Decision ${i + 1}`, `${r.decision}${r.reason_code ? ` (${r.reason_code})` : ""} on ${r.reviewed_at}`, r.recommended_action ? `Action: ${r.recommended_action}` : undefined));
  if (!rows.length) rows.push(row("R0", "Decision memory", "No human decisions recorded yet", "No proposals have been reviewed."));
  return { tool: "get_review_history", args: {}, rows, rowCount: rows.length, summary: `${reviews.length} decisions on record.` };
}

async function controlFailures(): Promise<ToolResult> {
  // Read control_checks off proposals (read-only). Count the deterministic
  // checks that failed and surface the most recent example.
  const actions = await q<any>(
    `select action_id, fidelity_passed, control_checks, to_char(created_at,'YYYY-MM-DD') as d
       from afi.proposed_actions order by created_at desc limit 50`, []);
  let fidelityFail = 0, citationFail = 0, authorityFail = 0;
  let latest: string | undefined;
  for (const a of actions) {
    const c = a.control_checks ?? {};
    const fid = a.fidelity_passed === false || c.fidelity_passed === false;
    const cite = Array.isArray(c.unknown_ids) && c.unknown_ids.length > 0;
    const auth = c.authority_violation === true;
    if (fid) fidelityFail++;
    if (cite) citationFail++;
    if (auth) authorityFail++;
    if (!latest && (fid || cite || auth)) latest = `${a.action_id} on ${a.d}`;
  }
  const rows: ToolRow[] = [
    row("K1", "Numeric fidelity failures", `${fidelityFail} of ${actions.length} proposals`, "A failure flags unmatched tokens for a human; p-values and dates can be false positives."),
    row("K2", "Citation failures (unknown IDs)", `${citationFail} of ${actions.length} proposals`, "A cited ID that is not in the evidence pack."),
    row("K3", "Authority violations", `${authorityFail} of ${actions.length} proposals`, "A proposal that tried to change price or contact customers; blocked by the guardrail."),
  ];
  if (latest) rows.push(row("K4", "Most recent control failure", latest, "See the proposal's control_checks in the Agent Trace."));
  return { tool: "get_control_failures", args: {}, rows, rowCount: rows.length, summary: `${fidelityFail} fidelity, ${citationFail} citation, ${authorityFail} authority failures in the last ${actions.length}.` };
}

async function economics(): Promise<ToolResult> {
  const econ = await getEconomics();
  // List-price assumptions: $0.20 / M input, $1.25 / M output (unit economics).
  const cost = (econ.totalPrompt / 1_000_000) * 0.2 + (econ.totalCompletion / 1_000_000) * 1.25;
  const perRun = econ.runs ? cost / econ.runs : 0;
  const rows: ToolRow[] = [
    row("E1", "Cost per experiment", `$${cost.toFixed(2)}`, `${econ.runs} runs, ${econ.totalTokens.toLocaleString()} tokens at list price.`),
    row("E2", "Cost per run", `$${perRun.toFixed(4)}`, `${Math.round(econ.totalTokens / (econ.runs || 1)).toLocaleString()} tokens per run.`),
    row("E3", "Total tokens measured", `${econ.totalTokens.toLocaleString()}`, `${econ.totalPrompt.toLocaleString()} input, ${econ.totalCompletion.toLocaleString()} output.`),
  ];
  return { tool: "get_economics", args: {}, rows, rowCount: rows.length, summary: `$${cost.toFixed(2)} per experiment over ${econ.runs} runs.` };
}

// search_evidence fuses several tools' rows and lets the caller keyword-match.
async function searchEvidence(target: string, queryStr: string): Promise<ToolResult> {
  const [v, f, p] = await Promise.all([peerVisibility(target), factorEffects(target), pricingPosition(target)]);
  const all = [...v.rows, ...f.rows, ...p.rows];
  const terms = queryStr.toLowerCase().split(/\s+/).filter((t) => t.length > 2);
  const scored = all
    .map((r) => ({ r, score: terms.reduce((s, t) => s + ((r.label + " " + r.value + " " + (r.detail ?? "")).toLowerCase().includes(t) ? 1 : 0), 0) }))
    .sort((a, b) => b.score - a.score);
  const rows = (scored.some((s) => s.score > 0) ? scored.filter((s) => s.score > 0) : scored).slice(0, 6).map((s) => s.r);
  return { tool: "search_evidence", args: { target, query: queryStr }, rows, rowCount: rows.length, summary: `Top ${rows.length} evidence items for "${queryStr.slice(0, 40)}".` };
}

// draft_action suggests a test but NEVER writes. It returns a proposed finding
// a human can send to the review queue via the existing PROPOSE_ACTION job.
async function draftAction(target: string): Promise<ToolResult> {
  const ctx = await getTargetContext(target);
  const f = await factorEffects(target);
  const drag = f.rows.find((r) => /-/.test(r.value));
  const rows: ToolRow[] = [
    row("D1", "Draft test (not submitted)", `Probe ${ctx?.product_name ?? target} with the segment where it loses most`, drag ? `Largest drag: ${drag.label} (${drag.value}). A human decides whether to send this to the review queue.` : "A human decides whether to send this to the review queue."),
  ];
  return { tool: "draft_action", args: { target }, rows, rowCount: rows.length, summary: "Drafted a test suggestion; no write performed." };
}

// Dispatch by tool name with typed args.
export async function runTool(name: ToolName, args: Record<string, unknown>): Promise<ToolResult> {
  const target = String(args.target ?? "capone_quicksilver");
  switch (name) {
    case "search_evidence": return searchEvidence(target, String(args.query ?? ""));
    case "get_peer_visibility": return peerVisibility(target);
    case "get_factor_effects": return factorEffects(target);
    case "get_pricing_position": return pricingPosition(target);
    case "get_apr_scenarios": return aprScenarios(target);
    case "get_rate_passthrough": return ratePassthrough(target);
    case "get_review_history": return reviewHistory();
    case "get_control_failures": return controlFailures();
    case "get_economics": return economics();
    case "draft_action": return draftAction(target);
    default: throw new Error(`Unknown tool ${name}`);
  }
}

// OpenAI tool schema for the agent loop.
export const TOOL_SCHEMAS = [
  { type: "function", function: { name: "search_evidence", description: "Search the evidence pack for a target card by keywords.", parameters: { type: "object", properties: { target: { type: "string" }, query: { type: "string" } }, required: ["query"] } } },
  { type: "function", function: { name: "get_peer_visibility", description: "Recommendation rate, rank, peer leader and concentration (HHI).", parameters: { type: "object", properties: { target: { type: "string" } } } } },
  { type: "function", function: { name: "get_factor_effects", description: "Factor effects (AME, LPM, Firth odds ratio, significance) for a card.", parameters: { type: "object", properties: { target: { type: "string" } } } } },
  { type: "function", function: { name: "get_pricing_position", description: "APR vs peer median, rank and open red flags for a card.", parameters: { type: "object", properties: { target: { type: "string" } } } } },
  { type: "function", function: { name: "get_apr_scenarios", description: "Rank under Hold, Cut and Hike FOMC scenarios and the industry forecast.", parameters: { type: "object", properties: { target: { type: "string" } } } } },
  { type: "function", function: { name: "get_rate_passthrough", description: "Fed-to-APR pass-through beta and its backtest.", parameters: { type: "object", properties: { target: { type: "string" } } } } },
  { type: "function", function: { name: "get_review_history", description: "Human decisions and reason codes on recent proposals.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_control_failures", description: "Counts of deterministic control-check failures on proposals.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "get_economics", description: "Cost per experiment, per run and total tokens.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "draft_action", description: "Draft a test suggestion for a card. Never writes; a human sends it to review.", parameters: { type: "object", properties: { target: { type: "string" } } } } },
] as const;
