import "server-only";
import type { ChatMessage, ChatCompletion, ModelClient, ToolSchemas } from "./loop";
import { defaultModel } from "../chat";

// Real model client for the agent loop: calls the managed OpenAI-compatible
// endpoint with tool calling. The API key is read from the environment and is
// never logged or returned. A 20s timeout bounds each step.

export function makeModelClient(): ModelClient {
  const base = process.env.ASU_AI_BASE_URL!.replace(/\/$/, "");
  const key = process.env.ASU_AI_API_KEY!;
  return async (messages: ChatMessage[], tools: ToolSchemas): Promise<ChatCompletion> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const body: Record<string, unknown> = {
        model: defaultModel(),
        temperature: 0.2,
        messages,
      };
      if (tools && tools.length) {
        body.tools = tools;
        body.tool_choice = "auto";
      }
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`AI endpoint ${res.status}`);
      return (await res.json()) as ChatCompletion;
    } finally {
      clearTimeout(timer);
    }
  };
}
