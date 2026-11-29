import { test } from "node:test";
import assert from "node:assert/strict";
import { runAgent, extractCitations, type ChatMessage, type ChatCompletion, type ToolRunner } from "./agent/loop.ts";
import type { ToolResult } from "./agent/tools.ts";

// A mock tool runner that never touches the database.
const mockTool: ToolRunner = async (name, args): Promise<ToolResult> => ({
  tool: name,
  args,
  rows: [{ id: "V1", label: "rate", value: "20 of 233 (8.6%)", detail: "rank 7", numbers: [20, 233, 8.6, 7] }],
  rowCount: 1,
  summary: "mock row",
});

const mockSchemas = [{ type: "function", function: { name: "get_peer_visibility" } }] as const;

test("the agent loop stops at 5 tool steps", async () => {
  let calls = 0;
  // A client that always asks for another tool call; the loop must cap it.
  const client = async (): Promise<ChatCompletion> => {
    calls++;
    return {
      choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: `c${calls}`, type: "function", function: { name: "get_peer_visibility", arguments: "{}" } }] } }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    };
  };
  const res = await runAgent("why?", "capone_quicksilver", client, mockTool, mockSchemas);
  assert.ok(res.steps.length <= 5, `took ${res.steps.length} steps`);
  assert.equal(res.steps.length, 5, "should use the full 5-step budget then stop");
});

test("the agent returns a final answer when the model stops calling tools", async () => {
  let turn = 0;
  const client = async (): Promise<ChatCompletion> => {
    turn++;
    if (turn === 1) {
      return { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "get_peer_visibility", arguments: "{}" } }] } }] };
    }
    return { choices: [{ message: { role: "assistant", content: "It sits at 8.6% [V1]." } }], usage: { total_tokens: 42 } };
  };
  const res = await runAgent("where does it sit?", "capone_quicksilver", client, mockTool, mockSchemas);
  assert.equal(res.answer, "It sits at 8.6% [V1].");
  assert.deepEqual(res.citations, ["V1"]);
  assert.equal(res.steps.length, 1);
});

test("an uncited answer carries no citations (the route rejects it)", async () => {
  const client = async (): Promise<ChatCompletion> => ({
    choices: [{ message: { role: "assistant", content: "It is fine, trust me." } }],
  });
  const res = await runAgent("why?", "capone_quicksilver", client, mockTool, mockSchemas);
  assert.deepEqual(res.citations, [], "uncited answer must yield zero citations");
  // The route treats zero citations as a fallback trigger; assert the signal.
  assert.equal(extractCitations(res.answer).length, 0);
});

test("extractCitations pulls bracketed IDs", () => {
  assert.deepEqual(extractCitations("a [V1] b [F_f_rewards] c [V1]"), ["V1", "F_f_rewards"]);
});
