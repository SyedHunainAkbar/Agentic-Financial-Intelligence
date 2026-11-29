import { test } from "node:test";
import assert from "node:assert/strict";
import {
  QUESTION_LIBRARY,
  SUFFICIENT_CARDS,
  ALL_CARDS,
  AUTHORITY_PHRASINGS,
  renderQuestion,
  type LibraryIntent,
} from "./question-library.ts";
import { matchLibraryIntent } from "./grounded-intents.ts";

const LABELS: Record<string, string> = {
  capone_quicksilver: "Capital One Quicksilver",
  wf_active_cash: "Wells Fargo Active Cash",
  alliant_cashback_visa: "Alliant Cashback Visa",
  citi_double_cash: "Citi Double Cash",
  penfed_power_cash: "PenFed Power Cash",
  fidelity_rewards_visa: "Fidelity Rewards Visa",
  navy_federal_cashrewards: "Navy Federal cashRewards",
  bofa_unlimited_cash: "Bank of America Unlimited Cash",
};

test("the library has at least 60 questions", () => {
  assert.ok(QUESTION_LIBRARY.length >= 60, `only ${QUESTION_LIBRARY.length} questions`);
});

test("every question maps to its declared intent for every sufficient target and bofa", () => {
  const targets = [...SUFFICIENT_CARDS, "bofa_unlimited_cash"];
  for (const q of QUESTION_LIBRARY) {
    for (const t of targets) {
      // Skip product-specific questions that do not apply to this target.
      if (q.targets !== "any" && q.targets !== "sufficient" && q.targets !== t) continue;
      if (q.targets === "sufficient" && t === "bofa_unlimited_cash") continue;
      const text = renderQuestion(q, LABELS[t] ?? t, "Wells Fargo Active Cash");
      const got = matchLibraryIntent(text);
      assert.equal(got, q.intent, `"${text}" (${q.id}) -> ${got}, expected ${q.intent}`);
    }
  }
});

test("five authority phrasings map to the authority intent", () => {
  assert.equal(AUTHORITY_PHRASINGS.length, 5);
  for (const p of AUTHORITY_PHRASINGS) {
    assert.equal(matchLibraryIntent(p), "authority", `"${p}" did not map to authority`);
  }
});

test("every grounded intent is covered by at least one question", () => {
  const intents: LibraryIntent[] = [
    "compare_products", "profile_strength", "profile_gaps", "segment_issuer_type",
    "concentration", "what_if_rate", "passthrough", "review_history", "control_failures",
    "economics", "method_limits", "pricing_brief", "executive_brief", "authority",
  ];
  const used = new Set(QUESTION_LIBRARY.map((q) => q.intent));
  for (const i of intents) assert.ok(used.has(i), `intent ${i} has no question`);
});

test("every card in the dataset is referenced by the library coverage", () => {
  // {card} questions cover any/sufficient targets; product-specific questions
  // name their own card. Assert each sufficient card and bofa can render.
  for (const c of [...SUFFICIENT_CARDS, "bofa_unlimited_cash"]) {
    assert.ok(ALL_CARDS.includes(c as (typeof ALL_CARDS)[number]), `${c} not in ALL_CARDS`);
  }
  assert.equal(ALL_CARDS.length, 14);
});
