"use client";
// Client helper for write actions. The passcode is kept for this browser tab only.
const KEY = "afi_passcode";
export function getPasscode(): string {
  try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; }
}
export function askPasscode(): string {
  const p = window.prompt("Presenter passcode (required for write actions):") ?? "";
  try { if (p) sessionStorage.setItem(KEY, p); } catch {}
  return p;
}
export async function post<T = any>(url: string, body: unknown): Promise<{ ok: boolean; data: T & { error?: string } }> {
  let pass = getPasscode() || askPasscode();
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-afi-passcode": pass }, body: JSON.stringify(body) });
  let r = await send();
  if (r.status === 401) { pass = askPasscode(); r = await send(); }
  const data = await r.json().catch(() => ({ error: "Unexpected response" }));
  return { ok: r.ok, data };
}
