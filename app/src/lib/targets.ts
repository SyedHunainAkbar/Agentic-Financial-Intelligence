import "server-only";
import { q, PRIMARY_EXPERIMENT } from "./db";
import { DEFAULT_TARGET, type Target } from "./targets-shared";

export { DEFAULT_TARGET, resolveTarget } from "./targets-shared";
export type { Target } from "./targets-shared";

// Products shown in the top-bar target switcher: the peer group with SUFFICIENT
// evidence in the primary experiment, ordered by recommendation rate. Falls back
// to the tracked flat-cash-back products if the view is unavailable.
export async function getTargets(experimentId = PRIMARY_EXPERIMENT): Promise<Target[]> {
  let rows: { product_id: string; issuer: string; product_name: string; evidence?: string; recommended?: number; runs?: number }[] = [];
  try {
    // Every tracked card: SUFFICIENT first (estimated drivers), then INSUFFICIENT
    // (visibility only, effects not estimated), each ordered by recommendation rate.
    rows = await q(
      `select v.product_id, v.issuer, v.product_name, upper(v.evidence) as evidence,
              v.recommended::int as recommended, v.runs::int as runs
         from afi.v_peer_visibility v
        where v.experiment_id = $1
        order by (upper(v.evidence) = 'SUFFICIENT') desc, v.rate desc`,
      [experimentId]
    );
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    try {
      rows = await q(
        `select product_id, issuer, product_name
           from afi.products
          where is_tracked and product_id <> 'other_untracked' and product_group = 'flat_cash_back'
          order by issuer, product_name`
      );
    } catch {
      rows = [];
    }
  }

  const targets: Target[] = rows.map((r) => ({
    product_id: r.product_id,
    issuer: r.issuer,
    product_name: r.product_name,
    label: `${r.issuer} ${r.product_name}`,
    evidence: r.evidence === "INSUFFICIENT" ? "INSUFFICIENT" : r.evidence === "SUFFICIENT" ? "SUFFICIENT" : undefined,
    recommended: r.recommended,
    runs: r.runs,
  }));

  if (!targets.some((t) => t.product_id === DEFAULT_TARGET)) {
    targets.unshift({
      product_id: DEFAULT_TARGET,
      issuer: "Capital One",
      product_name: "Quicksilver",
      label: "Capital One Quicksilver",
    });
  }
  return targets;
}
