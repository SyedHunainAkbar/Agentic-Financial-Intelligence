import "server-only";
import fs from "fs";
import path from "path";
import {
  getPeerVisibility,
  getMultiEffects,
  getPricing,
  getAprOutlook,
  getReviewHistory,
  getEconomics,
  getActions,
} from "../queries";

// The evidence index corpus: one document per fact, each with a stable id,
// title, source view and the numbers it asserts. Cached for 10 minutes so the
// index is not rebuilt on every request.

export type RagDoc = {
  id: string;
  title: string;
  source: string; // the database view or file the fact comes from
  text: string; // full searchable text
  numbers: number[];
};

const CACHE_MS = 10 * 60 * 1000;
const g = globalThis as unknown as { __afiRagCache?: { at: number; docs: RagDoc[] } };

function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of s.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Math.abs(Number(m[0])));
  return out;
}

const pct1 = (v: number) => `${v.toFixed(1)}%`;

// Static facts parsed from the methods doc, exposed for grounded method_limits
// and included in the corpus. Each H2 section becomes one fact.
let methodsCache: { id: string; title: string; summary: string; text: string }[] | null = null;
export function getMethodsFacts() {
  if (methodsCache) return methodsCache;
  let md = "";
  try {
    md = fs.readFileSync(path.join(process.cwd(), "src", "content", "methods.md"), "utf8");
  } catch {
    md = "";
  }
  const facts: { id: string; title: string; summary: string; text: string }[] = [];
  const sections = md.split(/\n## /).slice(1); // drop the H1 preamble
  sections.forEach((sec, i) => {
    const [titleLine, ...body] = sec.split("\n");
    const title = titleLine.trim();
    const text = body.join("\n").trim();
    const summary = text.split(/\n\n/)[0].replace(/\n/g, " ").slice(0, 240);
    facts.push({ id: `M${i + 1}`, title, summary, text });
  });
  methodsCache = facts;
  return facts;
}

export async function buildCorpus(): Promise<RagDoc[]> {
  if (g.__afiRagCache && Date.now() - g.__afiRagCache.at < CACHE_MS) return g.__afiRagCache.docs;

  const docs: RagDoc[] = [];
  const add = (id: string, title: string, source: string, text: string) =>
    docs.push({ id, title, source, text, numbers: numbersIn(text) });

  const [peers, effects, pricing, outlook, reviews, econ, actions] = await Promise.all([
    getPeerVisibility().catch(() => []),
    getMultiEffects().catch(() => []),
    getPricing().catch(() => null),
    getAprOutlook().catch(() => null),
    getReviewHistory().catch(() => []),
    getEconomics().catch(() => null),
    getActions().catch(() => null),
  ]);

  // Factor effects per card (one doc per card).
  for (const r of effects as any[]) {
    const parts = Object.entries(r.cells ?? {}).map(([term, c]: [string, any]) => {
      const ame = c.ame_pp === null ? "n/a" : `${c.ame_pp >= 0 ? "+" : ""}${c.ame_pp.toFixed(1)} pp`;
      const sig = c.p_value === null ? "" : c.p_value < 0.05 ? " significant" : " not significant";
      return `${term}: AME ${ame}${sig}`;
    });
    add(`FX_${r.product_id}`, `Factor effects for ${r.issuer} ${r.product_name}`, "afi.factor_effects",
      `Factor effects for ${r.issuer} ${r.product_name} (${r.product_id}). Average marginal effects on recommendation: ${parts.join("; ")}. Estimated with LPM HC3 and AME; Firth for the flagship. Effects only estimated above the 20-recommendation sufficiency rule.`);
  }

  // Peer visibility and concentration.
  const totalRec = (peers as any[]).reduce((s, p) => s + p.recommended, 0) || 1;
  const hhi = Math.round((peers as any[]).reduce((s, p) => { const sh = (100 * p.recommended) / totalRec; return s + sh * sh; }, 0));
  add("VIS_peers", "Peer visibility and recommendation share", "afi.v_peer_visibility",
    `AI recommendation rate by card: ${(peers as any[]).map((p) => `${p.issuer} ${p.product_name} ${pct1(p.rate_pct)} (${p.recommended}/${p.runs}, ${p.evidence})`).join("; ")}.`);
  add("VIS_hhi", "Recommendation concentration (HHI)", "afi.v_peer_visibility",
    `The Herfindahl index of AI recommendation share across ${(peers as any[]).length} cards is ${hhi}. A higher HHI means a few cards capture most recommendations. The leader is ${(peers as any[])[0]?.issuer ?? "n/a"} ${(peers as any[])[0]?.product_name ?? ""}.`);

  // Card margins and APR scenarios.
  if (outlook && (outlook as any).hasRate && (outlook as any).target) {
    const o: any = outlook;
    add("APR_margin", `Margin over prime for ${o.target.issuer} ${o.target.product_name}`, "afi.v_card_margins",
      `${o.target.issuer} ${o.target.product_name} minimum APR ${o.target.apr_min.toFixed(2)}%, margin over prime ${o.target.margin.toFixed(2)} pp. Prime now ${o.primeNow ? o.primeNow.value.toFixed(2) : "n/a"}%.`);
    if (o.overallRank) add("APR_scen", "APR rank under FOMC scenarios", "afi.v_apr_scenarios",
      `Rank ${o.overallRank.rank} of ${o.overallRank.n} under Hold, Cut 25 and Hike 25. Every card shifts about one for one, so relative rank is unchanged across scenarios, capped at two FOMC meetings.`);
    if (o.nextQuarter) add("APR_fcst", "Next-quarter industry APR forecast", "afi.industry_apr_forecast",
      `Next-quarter industry average APR forecast ${o.nextQuarter.point.toFixed(2)}%, 80% band ${o.nextQuarter.lo80.toFixed(2)}-${o.nextQuarter.hi80.toFixed(2)}%. Naive random-walk baseline; industry average, not an issuer decision.`);
  }

  // Rate pass-through and the backtest.
  if (outlook && (outlook as any).passthrough) {
    const pt: any = (outlook as any).passthrough;
    const bt: any = (outlook as any).backtest?.[0];
    add("PT_beta", "Rate pass-through beta", "afi.rate_passthrough",
      `Card APR pass-through beta from prime is ${pt.beta.toFixed(2)}, 95% CI ${pt.ciLow.toFixed(2)}-${pt.ciHigh.toFixed(2)} over ${pt.nQuarters} quarters. A Fed move passes through about one for one.`);
    if (bt) add("PT_backtest", "Pass-through backtest", "afi.forecast_backtest",
      `Backtest of the pass-through forecast: MAE ${bt.mae.toFixed(2)} pp at horizon ${bt.horizon_q}q, skill vs naive ${bt.skill_vs_naive.toFixed(2)} over ${bt.n_origins} origins. Stable enough to use.`);
  }

  // Pricing alerts.
  if (pricing) {
    const open = (pricing.alerts as any[]).filter((a) => a.status === "OPEN");
    add("ALERT_open", "Open pricing red flags", "afi.pricing_alerts",
      `There are ${open.length} open pricing red flags. ${open[0] ? `Latest: ${open[0].message}` : "None open."}`);
    if (pricing.position) {
      const p = pricing.position;
      add("PRICE_pos", "Pricing position vs peers", "afi.pricing_position_daily",
        `Minimum APR ${p.target.toFixed(2)}%, ${p.gap >= 0 ? "+" : ""}${p.gap} bps vs peer median ${p.median.toFixed(2)}%, rank ${p.rank} of ${p.peers + 1}.${p.isHighest ? " Highest rate in the group." : ""}`);
    }
  }

  // Decided reviews and proposals.
  (reviews as any[]).slice(0, 5).forEach((r, i) =>
    add(`REV_${i + 1}`, `Decision memory ${i + 1}`, "afi.v_review_history",
      `Human decision ${r.decision}${r.reason_code ? ` (${r.reason_code})` : ""} on ${r.reviewed_at}.${r.recommended_action ? ` Proposed action: ${r.recommended_action}.` : ""}`));

  // Control check failures.
  if (actions) {
    const acts = (actions as any).actions as any[];
    let fid = 0, cite = 0, auth = 0;
    for (const a of acts) {
      const c = a.control_checks ?? {};
      if (a.fidelity_passed === false || c.fidelity_passed === false) fid++;
      if (Array.isArray(c.unknown_ids) && c.unknown_ids.length) cite++;
      if (c.authority_violation === true) auth++;
    }
    add("CTRL_fail", "Control-check failures on proposals", "afi.proposed_actions",
      `Of ${acts.length} recent proposals, ${fid} failed numeric fidelity, ${cite} failed citation, ${auth} failed authority. Fidelity false positives on p-values and dates are expected; a reviewer judges.`);
  }

  // Economics totals.
  if (econ) {
    const cost = (econ.totalPrompt / 1_000_000) * 0.2 + (econ.totalCompletion / 1_000_000) * 1.25;
    add("ECON_total", "Unit economics totals", "afi.experiment_runs token usage",
      `The measurement used ${econ.totalTokens.toLocaleString()} tokens over ${econ.runs} runs, costing about $${cost.toFixed(2)} per experiment at list price ($0.20/M input, $1.25/M output).`);
  }

  // Methods facts from the markdown doc.
  for (const f of getMethodsFacts()) {
    add(`M_${f.id}`, f.title, "src/content/methods.md", `${f.title}. ${f.text}`);
  }

  g.__afiRagCache = { at: Date.now(), docs };
  return docs;
}
