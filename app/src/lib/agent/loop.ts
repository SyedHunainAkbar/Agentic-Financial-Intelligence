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

function extractCitations(text: string): string[] {
  return [...new Set((text.match(/\[([A-Za-z0-9_]+)\]/g) ?? []).map((m) => m.slice(1, -1)))];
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
      // Final answer.
      const answer = msg.content ?? "";
      return { answer, citations: extractCitations(answer), steps, rows, usage };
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
    if (steps.length >= MAX_STEPS) {
      const finalCompletion = await client([...messages, { role: "system", content: "Step budget reached. Give the final answer now, citing tool result IDs. Do not call tools." }], []);
      usage = finalCompletion.usage ?? usage;
      const answer = finalCompletion.choices[0]?.message?.content ?? "";
      return { answer, citations: extractCitations(answer), steps, rows, usage };
    }
  }
  return { answer: "", citations: [], steps, rows, usage };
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
