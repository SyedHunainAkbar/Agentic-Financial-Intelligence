// Client-safe target types and constants (no server-only imports).
export type Target = { product_id: string; issuer: string; product_name: string; label: string; evidence?: "SUFFICIENT" | "INSUFFICIENT"; recommended?: number; runs?: number };

export const DEFAULT_TARGET = "capone_quicksilver";

// Resolve the active target id from a ?target= value, defaulting safely.
export function resolveTarget(targets: Target[], requested?: string | null): Target {
  const found = requested ? targets.find((t) => t.product_id === requested) : undefined;
  return found ?? targets.find((t) => t.product_id === DEFAULT_TARGET) ?? targets[0];
}
