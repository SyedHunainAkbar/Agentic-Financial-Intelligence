import { test } from "node:test";
import assert from "node:assert/strict";
import { bm25Rank, type RankDoc } from "./rag/bm25.ts";
import { validate, numbersIn } from "./chat-validate.ts";

// A representative fixture corpus (one doc per fact), mirroring buildCorpus.
const CORPUS: RankDoc[] = [
  { id: "FX_capone_quicksilver", title: "Factor effects for Capital One Quicksilver", text: "Factor effects for Capital One Quicksilver. Rewards maximization is the strongest drag on recommendation; simplicity and no annual fee lift it. Average marginal effects estimated with LPM HC3 and Firth. Quicksilver loses rewards seekers." },
  { id: "VIS_peers", title: "Peer visibility and recommendation share", text: "AI recommendation rate by card: Wells Fargo Active Cash, Alliant, Citi Double Cash, Capital One Quicksilver." },
  { id: "VIS_hhi", title: "Recommendation concentration HHI", text: "The Herfindahl index of recommendation share across 14 cards. A higher HHI means a few cards capture most recommendations." },
  { id: "APR_scen", title: "APR rank under FOMC scenarios", text: "Rank under Hold, Cut 25 and Hike 25. Every card shifts about one for one." },
  { id: "PT_beta", title: "Rate pass-through beta", text: "Card APR pass-through beta from prime is about one. A Fed move passes through to card APR." },
  { id: "ECON_total", title: "Unit economics totals", text: "The measurement used tokens over runs, costing about a dollar per experiment at list price." },
  { id: "M_M1", title: "Firth logistic regression", text: "Firth penalized likelihood gives finite coefficients when recommendations are rare." },
];

test("BM25 ranks the factor-effects doc first for the rewards question", () => {
  const ranked = bm25Rank(CORPUS, "why does quicksilver lose rewards seekers");
  assert.equal(ranked[0].doc.id, "FX_capone_quicksilver", `top was ${ranked[0].doc.id}`);
});

// A fixture "pack" of answers whose numbers all come from the pack items.
const PACK = {
  items: [
    { id: "V1", numbers: numbersIn("20 of 233 runs (8.6%), 95% CI 5.7%-12.9%") },
    { id: "F_f_rewards", numbers: numbersIn("AME -9.4 pp (p <0.001)") },
    { id: "P1", numbers: numbersIn("Minimum APR 19.49%, +120 bps vs peer median, rank 6 of 8") },
  ],
  byId: { V1: {}, F_f_rewards: {}, P1: {} },
};

test("fixture pack answers have resolving citations and numeric_check true", () => {
  const cases = [
    { answer: "It sits at 8.6% of runs [V1].", citations: ["V1"] },
    { answer: "Rewards maximization drags it by 9.4 pp [F_f_rewards].", citations: ["F_f_rewards"] },
    { answer: "Minimum APR 19.49%, +120 bps vs median, rank 6 of 8 [P1].", citations: ["P1"] },
  ];
  for (const c of cases) {
    const r = validate(c.answer, c.citations, PACK);
    assert.deepEqual(r.citations, c.citations, `citations for "${c.answer}"`);
    assert.equal(r.numeric_check, true, `numeric_check for "${c.answer}" (unsupported ${r.unsupported})`);
  }
});

test("an invented number fails the numeric check", () => {
  const r = validate("It sits at 42.7% of runs [V1].", ["V1"], PACK);
  assert.equal(r.numeric_check, false);
  assert.ok(r.unsupported.includes(42.7));
});

test("an unknown citation id is dropped", () => {
  const r = validate("See [ZZ9].", ["ZZ9"], PACK);
  assert.deepEqual(r.citations, []);
});
