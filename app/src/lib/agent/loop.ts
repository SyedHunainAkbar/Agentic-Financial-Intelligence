// No server-only import here so the loop is unit-testable with a mock client
// and a mock tool runner. The real tool runner (which touches the database) is
// injected by the route.
import type { ToolName, ToolResult, ToolRow } from "./tools";
import type { LibraryIntent } from "../question-library";

export type ToolRunner = (name: ToolName, args: Record<string, unknown>) => Promise<ToolResult>;
export type ToolSchemas = readonly unknown[];

// The agentic analyst: an OpenAI tool-calling loop capped at 5 steps, plus a
// deterministic grounded mode that runs the same tools selected by intent so
// both modes produce an Agent steps panel. The model client is injectable so
// the loop can be unit-tested with a mock.

export type AgentStep = {
  tool: string;
  args: Record<string, unknown>;
  rowCount: number;
  ms: number;
  summary: string;
};

export type AgentResult = {
  answer: string;
  citations: string[];
  steps: AgentStep[];
  plan: string;
  rows: ToolRow[]; // every tool row gathered, for validation and the sources panel
  status: "Verified" | "Fell back";
  mode: "AI" | "Grounded";
};

// Minimal chat-completions client shape the loop depends on. The real client
// calls the managed OpenAI endpoint; tests pass a mock.
export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};
export type ChatCompletion = {
  choices: { message: ChatMessage; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};
export type ModelClient = (messages: ChatMessage[], tools: ToolSchemas) => Promise<ChatCompletion>;

const MAX_STEPS = 5;

const AGENT_SYSTEM = `You are the AFI agentic analyst for a bank audience. Answer questions about one credit card's AI recommendation performance using ONLY the typed tools provided.
Rules:
- Call tools to gather evidence before answering. You may call at most ${MAX_STEPS} tools.
- Cite the tool result IDs you used in square brackets, e.g. [V1] or [F_f_rewards]. Every claim with a number must carry a citation.
- Lead with a plain-language answer, then one line beginning "Detail:" with the key statistic.
- Never recommend or carry out a price change, publication, or customer contact. Decision authority is human only.
- Do not invent numbers. Every number must come from a tool result.
Keep the final answer under 160 words.`;

// Citations: [ID] or 【ID】 forms, plus any known tool-row ID written bare
// (models sometimes drop the brackets). Unknown IDs are dropped later by validate().
function extractCitations(text: string, knownIds: string[] = []): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/[\[【]\s*([A-Za-z0-9_]+)\s*[\]】]/g)) found.add(m[1]);
  for (const id of knownIds) {
    if (new RegExp(`(^|[^A-Za-z0-9_])${id}([^A-Za-z0-9_]|$)`).test(text)) found.add(id);
  }
  return [...found];
}

// Message content can arrive as a string or as an array of text parts.
function textOf(msg: ChatMessage | undefined): string {
  const c = (msg as any)?.content;
  let t = "";
  if (typeof c === "string") t = c;
  else if (Array.isArray(c)) t = c.map((p: any) => (typeof p === "string" ? p : p?.text ?? "")).join("");
  // The chat renders plain text, so strip markdown emphasis the model may add.
  return t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1");
}

// ---- AI agent loop ----
export async function runAgent(
  question: string,
  target: string,
  client: ModelClient,
  toolRunner: ToolRunner,
  schemas: ToolSchemas
): Promise<{ answer: string; citations: string[]; steps: AgentStep[]; rows: ToolRow[]; usage?: ChatCompletion["usage"] }> {
  const messages: ChatMessage[] = [
    { role: "system", content: AGENT_SYSTEM },
    { role: "user", content: `Target card: ${target}\nQuestion: ${question}` },
  ];
  const steps: AgentStep[] = [];
  const rows: ToolRow[] = [];
  let usage: ChatCompletion["usage"] | undefined;

  for (let i = 0; i < MAX_STEPS; i++) {
    const completion = await client(messages, schemas);
    usage = completion.usage ?? usage;
    const msg = completion.choices[0]?.message;
    if (!msg) break;
    messages.push(msg);

    const calls = msg.tool_calls ?? [];
    if (calls.length === 0) {
      const answer = textOf(msg);
      const ids = rows.map((r) => r.id);
      const citations = extractCitations(answer, ids);
      if (answer.trim() && citations.length) return { answer, citations, steps, rows, usage };
      return finalize(messages, rows, steps, client, usage);
    }

    // Execute each tool call (capped by the loop and the remaining budget).
    for (const call of calls) {
      if (steps.length >= MAX_STEPS) break;
      let result: ToolResult;
      const t0 = Date.now();
      try {
        const args = JSON.parse(call.function.arguments || "{}");
        if (!args.target) args.target = target;
        result = await toolRunner(call.function.name as ToolName, args);
      } catch (e) {
        result = { tool: call.function.name, args: {}, rows: [], rowCount: 0, summary: `Tool error: ${(e as Error).message}` };
      }
      const ms = Date.now() - t0;
      steps.push({ tool: result.tool, args: result.args, rowCount: result.rowCount, ms, summary: result.summary });
      rows.push(...result.rows);
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result.rows.map((r) => ({ id: r.id, label: r.label, value: r.value, detail: r.detail }))),
      });
    }
    // If we have hit the step cap, ask once more for a final answer with no tools.
    if (steps.length >= MAX_STEPS) return finalize(messages, rows, steps, client, usage);
  }
  return finalize(messages, rows, steps, client, usage);
}

// Final synthesis: one no-tools call that must cite the gathered row IDs. Used
// when the step budget is spent, the loop ends, or the model answered without
// citations. The route still validates citations and numbers afterwards.
async function finalize(
  messages: ChatMessage[],
  rows: ToolRow[],
  steps: AgentStep[],
  client: ModelClient,
  usage: ChatCompletion["usage"] | undefined
) {
  const ids = [...new Set(rows.map((r) => r.id))];
  if (!ids.length) return { answer: "", citations: [], steps, rows, usage };
  const evidence = rows.map((r) => `[${r.id}] ${r.label}: ${r.value}${r.detail ? ` (${r.detail})` : ""}`).join("\n");
  const instruction = `Write the final answer now using only this evidence. Do not call tools. Cite IDs in square brackets after each claim, choosing from: ${ids.join(", ")}. Lead with a plain-language answer, then one line beginning "Detail:". Under 160 words. Decision authority is human only.\n\nEvidence:\n${evidence}`;
  const finalMsgs: ChatMessage[] = [messages[0], messages[1], { role: "user", content: instruction }];
  const fc = await client(finalMsgs, []);
  usage = fc.usage ?? usage;
  const answer = textOf(fc.choices[0]?.message);
  return { answer, citations: extractCitations(answer, ids), steps, rows, usage };
}

// ---- grounded deterministic tool selection by intent ----
// Each library intent maps to the tools a careful analyst would run. Grounded
// mode runs them in order and composes the answer from the rows, so it shows
// the same Agent steps panel as AI mode.
const INTENT_TOOLS: Record<LibraryIntent, ToolName[]> = {
  compare_products: ["get_peer_visibility"],
  profile_strength: ["get_factor_effects", "get_peer_visibility"],
  profile_gaps: ["get_factor_effects"],
  segment_issuer_type: ["get_peer_visibility"],
  concentration: ["get_peer_visibility"],
  what_if_rate: ["get_apr_scenarios", "get_rate_passthrough"],
  passthrough: ["get_rate_passthrough"],
  review_history: ["get_review_history"],
  control_failures: ["get_control_failures"],
  economics: ["get_economics"],
  method_limits: [],
  pricing_brief: ["get_pricing_position"],
  executive_brief: ["get_peer_visibility", "get_factor_effects", "get_pricing_position"],
  authority: ["get_pricing_position"],
};

export async function runGroundedTools(intent: LibraryIntent, target: string, toolRunner: ToolRunner): Promise<{ steps: AgentStep[]; rows: ToolRow[] }> {
  const steps: AgentStep[] = [];
  const rows: ToolRow[] = [];
  for (const name of INTENT_TOOLS[intent]) {
    const t0 = Date.now();
    const result = await toolRunner(name, { target });
    steps.push({ tool: result.tool, args: result.args, rowCount: result.rowCount, ms: Date.now() - t0, summary: result.summary });
    rows.push(...result.rows);
  }
  return { steps, rows };
}

// The list of tools each intent uses, exported so callers (and tests) can see
// the deterministic plan without executing it.
export { INTENT_TOOLS };

export { extractCitations };
