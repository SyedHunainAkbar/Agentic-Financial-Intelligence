import "server-only";
import { getTargetContext, DEFAULT_TARGET, type TargetContext } from "./queries";

// Read ?target=, validate it resolves to a real product in the peer set, and
// return its context. Unknown or missing targets fall back to the default.
export async function resolvePageTarget(requested?: string | null): Promise<TargetContext> {
  const id = (requested ?? "").trim();
  if (id && id !== DEFAULT_TARGET) {
    const ctx = await getTargetContext(id);
    if (ctx) return ctx;
  }
  const fallback = await getTargetContext(DEFAULT_TARGET);
  return (
    fallback ?? {
      product_id: DEFAULT_TARGET,
      issuer: "Capital One",
      product_name: "Quicksilver Rewards",
      label: "Capital One Quicksilver Rewards",
      evidence: "SUFFICIENT",
      recommended: 0,
      runs: 0,
      rate_pct: 0,
      hasMonitor: true,
    }
  );
}

// Preserve the active target in the browser tab title.
export function tabTitle(page: string, product: string) {
  return `AFI · ${page} · ${product}`;
}
