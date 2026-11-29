import { test } from "node:test";
import assert from "node:assert/strict";
import { matchIntent, type Intent } from "./chat-intents.ts";

// The six suggested questions from the Evidence Chat empty state, each mapped
// to the intent its grounded template should serve.
const SUGGESTED: [string, Intent][] = [
  ["Why does this card lose rewards seekers?", "drivers"],
  ["Which card does AI favor most, and why?", "visibility"],
  ["Are we the highest rate in our group?", "pricing"],
  ["What happens if the Fed cuts twice?", "outlook"],
  ["What should we test next?", "next_test"],
  ["Explain this to an executive in three bullets.", "executive"],
];

// Four paraphrases that exercise the priority rules (pricing beats outlook; a
// bare "rate" does not select outlook).
const PARAPHRASES: [string, Intent][] = [
  ["Which card in the group has the most expensive APR?", "pricing"],
  ["If the FOMC hikes, where does our rank land?", "outlook"],
  ["Summarise this for the board in three bullets.", "executive"],
  ["What drives our recommendation rate down for reward chasers?", "drivers"],
];

test("suggested questions map to their intents", () => {
  for (const [q, expected] of SUGGESTED) {
    assert.equal(matchIntent(q), expected, `"${q}" should be ${expected}`);
  }
});

test("paraphrases map to their intents", () => {
  for (const [q, expected] of PARAPHRASES) {
    assert.equal(matchIntent(q), expected, `"${q}" should be ${expected}`);
  }
});

test("pricing position beats rate outlook", () => {
  assert.equal(matchIntent("Are we the highest rate in our group?"), "pricing");
  assert.equal(matchIntent("highest APR vs peer median?"), "pricing");
});

test("the bare word 'rate' does not select outlook", () => {
  // No position phrase and no Fed keyword: falls through to visibility.
  assert.notEqual(matchIntent("what is our rate"), "outlook");
});
