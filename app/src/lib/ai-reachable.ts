import "server-only";
import { aiConfigured, defaultModel } from "./chat";

// Cached AI reachability probe for /api/health: a 1-token test call, cached for
// 5 minutes. Never logs or returns the key.

const CACHE_MS = 5 * 60 * 1000;
const g = globalThis as unknown as { __afiAiReachable?: { at: number; ok: boolean } };

export async function aiReachable(): Promise<boolean> {
  if (!aiConfigured()) return false;
  if (g.__afiAiReachable && Date.now() - g.__afiAiReachable.at < CACHE_MS) return g.__afiAiReachable.ok;

  let ok = false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const base = process.env.ASU_AI_BASE_URL!.replace(/\/$/, "");
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ASU_AI_API_KEY}` },
      signal: controller.signal,
      body: JSON.stringify({ model: defaultModel(), max_tokens: 1, messages: [{ role: "user", content: "ok" }] }),
    });
    ok = res.ok;
  } catch {
    ok = false;
  } finally {
    clearTimeout(timer);
  }
  g.__afiAiReachable = { at: Date.now(), ok };
  return ok;
}
