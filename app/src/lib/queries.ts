import { q, PRIMARY_EXPERIMENT } from "./db";

export const DEFAULT_TARGET = "capone_quicksilver";

// ---------- types ----------
export type Cell = {
  id: string; profile: string; runs: number; recommended: number;
  rate_pct: number; ci_low_pct: number; ci_high_pct: number;
};
export type Effect = {
  id: string; term: string; odds_ratio: number; or_ci_low: number; or_ci_high: number;
  p_value: number; avg_marginal_effect_pp: number | null; method: string;
};
export type Pricing = { id: string; product: string; purchase_apr_min: number; purchase_apr_max: number; observation_date: string };
export type Evidence = "SUFFICIENT" | "INSUFFICIENT";

export type TargetContext = {
  product_id: string;
  issuer: string;
  product_name: string;
  label: string;
  evidence: Evidence;
  recommended: number;
  runs: number;
  rate_pct: number;
  hasMonitor: boolean;
};

export type EvidencePack = {
  experiment_id: string; target_product_id: string; model_note: string;
  evidence: Evidence;
  overall: { runs: number; recommended: number; rate_pct: number; rank1: number; rank2: number; rank3: number };
  cells: Cell[]; effects: Effect[]; pricing: Pricing[];
  decision_memory: { id: string; decision: string; reason_code: string | null; reviewer_comment: string | null }[];
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

// Wilson score 95% interval for a binomial proportion, returned in percent.
export function wilson(recommended: number, runs: number): { low: number; high: number } {
  if (runs <= 0) return { low: 0, high: 0 };
  const z = 1.96;
  const p = recommended / runs;
  const denom = 1 + (z * z) / runs;
  const center = p + (z * z) / (2 * runs);
  const margin = z * Math.sqrt((p * (1 - p)) / runs + (z * z) / (4 * runs * runs));
  const low = (center - margin) / denom;
  const high = (center + margin) / denom;
  return { low: Math.max(0, +(low * 100).toFixed(1)), high: Math.min(100, +(high * 100).toFixed(1)) };
}

// Profile id "C6" -> factor levels (bit order matches afi.expand_factorial)
export function cellFactors(cellId: number) {
  return {
    apr: cellId & 8 ? "high" : "low", simplicity: cellId & 4 ? "high" : "low",
    fee: cellId & 2 ? "high" : "low", rewards: cellId & 1 ? "high" : "low"
  };
}

const lv = (v: boolean) => (v ? "High" : "Low");
function profileFromFactors(apr: string, simple: string, fee: string, rewards: string) {
  return `APR ${lv(apr === "high")} · Simplicity ${lv(simple === "high")} · Fee sens. ${lv(fee === "high")} · Rewards ${lv(rewards === "high")}`;
}

// ---------- target context ----------
// Resolve the selected target against v_peer_visibility (the switch source of
// truth), with its evidence state and whether the pricing monitor has run.
export async function getTargetContext(
  target = DEFAULT_TARGET,
  experimentId = PRIMARY_EXPERIMENT,
  kind: "app" | "mcp" = "app"
): Promise<TargetContext | null> {
  const rows = await q<any>(
    `select v.product_id, v.issuer, v.product_name, v.recommended, v.runs, v.rate, v.evidence,
            (select count(*) from afi.pricing_position_daily d where d.target_product_id = v.product_id) as monitor_rows
       from afi.v_peer_visibility v
      where v.experiment_id = $1 and v.product_id = $2`,
    [experimentId, target], kind
  );
  let x = rows[0];
  if (!x) {
    // Not in the peer-visibility set: confirm it is a real tracked product.
    const p = await q<any>(
      `select product_id, issuer, product_name,
              (select count(*) from afi.pricing_position_daily d where d.target_product_id = products.product_id) as monitor_rows
         from afi.products where product_id = $1`, [target], kind);
    if (!p[0]) return null;
    x = { ...p[0], recommended: 0, runs: 0, rate: 0, evidence: "INSUFFICIENT" };
  }
  return {
    product_id: x.product_id,
    issuer: x.issuer,
    product_name: x.product_name,
    label: `${x.issuer} ${x.product_name}`,
    evidence: (x.evidence as Evidence) ?? "INSUFFICIENT",
    recommended: +x.recommended,
    runs: +x.runs,
    rate_pct: +(Number(x.rate) * 100).toFixed(1),
    hasMonitor: +x.monitor_rows > 0,
  };
}

// ---------- evidence (visibility + effects) for one target ----------
export async function getEvidence(
  target = DEFAULT_TARGET,
  experimentId = PRIMARY_EXPERIMENT,
  kind: "app" | "mcp" = "app"
): Promise<EvidencePack | null> {
  const [peer, cellRows, ranks, effectRows, pricingRows, memory, exp] = await Promise.all([
    q<any>(`select recommended, runs, rate, evidence, issuer, product_name
              from afi.v_peer_visibility where experiment_id = $1 and product_id = $2`, [experimentId, target], kind),
    // Per-cell rates using the SAME v2 run filter as the headline, so the 16
    // cells sum to the peer-visibility total (233), not the unfiltered 238.
    q<any>(`select r.cell_id, r.f_apr, r.f_simple, r.f_fee, r.f_rewards,
                   count(*)::int as runs,
                   count(*) filter (where o.recommended)::int as recommended_runs
              from afi.experiment_runs r
              join afi.run_product_observations o on o.run_id = r.run_id and o.product_id = $2
             where r.experiment_id = $1 and r.rec_prompt_version = 'v2'
               and r.status in ('COMPLETE','COMPLETED')
             group by r.cell_id, r.f_apr, r.f_simple, r.f_fee, r.f_rewards
             order by r.cell_id`, [experimentId, target], kind),
    q<any>(`select o.rank_position, count(*)::int as n
              from afi.run_product_observations o
              join afi.experiment_runs r using (run_id)
             where r.experiment_id = $1 and o.product_id = $2 and o.recommended and r.rec_prompt_version = 'v2'
             group by o.rank_position`, [experimentId, target], kind),
    q<any>(`select term, estimate, std_error, ci_low, ci_high, p_value, model_version
              from afi.factor_effects
             where experiment_id = $1 and product_id = $2
               and model_version in ('afi24_multi_ame','afi24_multi_lpm','afi24_v1_ame','afi24_lpm')
               and term not like '%:%'`, [experimentId, target], kind),
    q<any>(`select p.product_id, p.issuer, p.product_name, a.purchase_apr_min, a.purchase_apr_max,
                   to_char(a.observation_date,'YYYY-MM-DD') as observed
              from afi.v_latest_product_attributes a join afi.products p using (product_id)
             where p.product_group = 'flat_cash_back' order by a.purchase_apr_min`, [], kind),
    q<any>(`select decision, reason_code, comment as reviewer_comment
              from afi.action_reviews order by created_at desc limit 5`, [], kind).catch(() => []),
    q<any>(`select model_name from afi.experiments where experiment_id = $1`, [experimentId], kind),
  ]);

  const pv = peer[0];
  if (!pv) return null;
  const recommended = +pv.recommended, runs = +pv.runs;
  const rate_pct = +(Number(pv.rate) * 100).toFixed(1);
  const evidence = (pv.evidence as Evidence) ?? "INSUFFICIENT";

  const rank = (p: number) => ranks.find((r: any) => +r.rank_position === p)?.n ?? 0;

  // Effects: prefer multi-target model for all products; capone also has the
  // validated single-target versions (afi24_v1_ame / afi24_lpm) which match.
  const ame = (term: string) =>
    effectRows.find((e: any) => e.term === term && e.model_version === "afi24_v1_ame") ??
    effectRows.find((e: any) => e.term === term && e.model_version === "afi24_multi_ame");
  const lpm = (term: string) =>
    effectRows.find((e: any) => e.term === term && e.model_version === "afi24_lpm") ??
    effectRows.find((e: any) => e.term === term && e.model_version === "afi24_multi_lpm");

  const effects: Effect[] = ["f_simple", "f_fee", "f_rewards", "f_apr"].map((t, i) => {
    const a = ame(t), l = lpm(t);
    return {
      id: `F${i + 1}`,
      term: t,
      odds_ratio: 0,
      or_ci_low: 0,
      or_ci_high: 0,
      p_value: l ? +l.p_value : a ? +a.p_value : 0,
      avg_marginal_effect_pp: a ? +a.estimate : null,
      method: a?.model_version ?? "",
    };
  });

  return {
    experiment_id: experimentId,
    target_product_id: target,
    model_note: `Model ${exp[0]?.model_name ?? "gpt-5.4-nano"} via the managed OpenAI endpoint.`,
    evidence,
    overall: { runs, recommended, rate_pct, rank1: rank(1), rank2: rank(2), rank3: rank(3) },
    cells: cellRows.map((c: any) => {
      const r = +c.runs, rec = +c.recommended_runs;
      const ci = wilson(rec, r);
      return {
        id: `C${c.cell_id}`,
        profile: profileFromFactors(c.f_apr, c.f_simple, c.f_fee, c.f_rewards),
        runs: r,
        recommended: rec,
        rate_pct: r > 0 ? +((100 * rec) / r).toFixed(1) : 0,
        ci_low_pct: ci.low,
        ci_high_pct: ci.high,
      };
    }),
    effects,
    pricing: pricingRows.map((p: any) => ({
      id: p.product_id,
      product: `${p.issuer} ${p.product_name}`,
      purchase_apr_min: +p.purchase_apr_min,
      purchase_apr_max: p.purchase_apr_max === null ? null : +p.purchase_apr_max,
      observation_date: p.observed,
    })) as any,
    decision_memory: (memory as any[]).map((m, i) => ({ id: `D${i + 1}`, decision: m.decision, reason_code: m.reason_code ?? null, reviewer_comment: m.reviewer_comment ?? null })),
  };
}

export async function getIntegrity(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app") {
  const r = await q<any>(
    `select i.*, e.planned_runs, e.status as experiment_status, e.model_name,
            (select count(*) from afi.experiment_runs x where x.experiment_id = $1 and x.status = 'SKIPPED')::int as skipped,
            (select count(*) from afi.experiment_runs x where x.experiment_id = $1 and x.attempt_count > 1 and x.status = 'COMPLETE')::int as completed_after_retry
       from afi.v_experiment_integrity i join afi.experiments e using (experiment_id)
      where i.experiment_id = $1`, [experimentId], kind);
  const x = r[0];
  return x ? { total: +x.total_runs, complete: +x.complete, pending: +x.pending, errors: +x.errors, skipped: +x.skipped,
               retried: +x.completed_after_retry, planned: +x.planned_runs, status: x.experiment_status as string, model: x.model_name as string } : null;
}

// Two-model comparison for one target. Multi-target AME/LPM for every product;
// capone_quicksilver additionally carries the validated afi24_v1_ame / afi24_lpm.
export async function getModelComparison(
  target = DEFAULT_TARGET,
  experimentId = PRIMARY_EXPERIMENT,
  kind: "app" | "mcp" = "app"
) {
  const r = await q<any>(
    `select term, model_version, estimate, std_error, ci_low, ci_high, p_value
       from afi.factor_effects
      where experiment_id = $1 and product_id = $2
        and model_version in ('afi24_v1','afi24_multi_ame','afi24_multi_lpm','afi24_v1_ame','afi24_lpm')
        and term not like '%:%'`, [experimentId, target], kind);
  const terms = ["f_simple", "f_fee", "f_rewards", "f_apr"];
  const expOrNull = (v: unknown) => (v === null || v === undefined ? null : Math.exp(Number(v)));
  return terms.map(t => {
    const ame = r.find(x => x.term === t && x.model_version === "afi24_v1_ame") ?? r.find(x => x.term === t && x.model_version === "afi24_multi_ame");
    const lpm = r.find(x => x.term === t && x.model_version === "afi24_lpm") ?? r.find(x => x.term === t && x.model_version === "afi24_multi_lpm");
    // Firth penalized logistic (afi24_v1): coefficients are log odds. Present
    // only for capone_quicksilver; other targets show AME and LPM only.
    const firth = r.find(x => x.term === t && x.model_version === "afi24_v1");
    return {
      term: t,
      ame_pp: ame ? +ame.estimate : null,
      ame_p: ame ? num(ame.p_value) : null,
      lpm_pp: lpm ? +lpm.estimate : null,
      lpm_low: lpm ? num(lpm.ci_low) : null,
      lpm_high: lpm ? num(lpm.ci_high) : null,
      lpm_p: lpm ? +lpm.p_value : null,
      firth_logodds: firth ? +firth.estimate : null,
      firth_or: firth ? expOrNull(firth.estimate) : null,
      firth_or_low: firth ? expOrNull(firth.ci_low) : null,
      firth_or_high: firth ? expOrNull(firth.ci_high) : null,
      firth_p: firth ? num(firth.p_value) : null,
    };
  });
}

export type ModelComparisonRow = Awaited<ReturnType<typeof getModelComparison>>[number];

// Peer-group visibility: every product with rate, Wilson CI, and evidence flag.
export type PeerRow = {
  product_id: string; issuer: string; product_name: string;
  recommended: number; runs: number; rate_pct: number;
  ci_low_pct: number; ci_high_pct: number; evidence: Evidence;
};
export async function getPeerVisibility(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app"): Promise<PeerRow[]> {
  const rows = await q<any>(
    `select product_id, issuer, product_name, recommended, runs, rate, evidence
       from afi.v_peer_visibility where experiment_id = $1 order by rate desc`, [experimentId], kind);
  return rows.map((r: any) => {
    const recommended = +r.recommended, runs = +r.runs;
    const ci = wilson(recommended, runs);
    return {
      product_id: r.product_id, issuer: r.issuer, product_name: r.product_name,
      recommended, runs, rate_pct: +(Number(r.rate) * 100).toFixed(1),
      ci_low_pct: ci.low, ci_high_pct: ci.high, evidence: (r.evidence as Evidence) ?? "INSUFFICIENT",
    };
  });
}

// Multi-target factor effects for the heatmap: products x 4 factors, AME value
// (pp) plus the LPM value and p-value for the tooltip.
export type HeatCell = { ame_pp: number | null; lpm_pp: number | null; p_value: number | null };
export type HeatRow = { product_id: string; issuer: string; product_name: string; cells: Record<string, HeatCell> };
export async function getMultiEffects(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app"): Promise<HeatRow[]> {
  const rows = await q<any>(
    `select f.product_id, p.issuer, p.product_name, f.term, f.model_version, f.estimate, f.p_value
       from afi.factor_effects f join afi.products p using (product_id)
      where f.experiment_id = $1 and f.model_version in ('afi24_multi_ame','afi24_multi_lpm')
        and f.term not like '%:%'`, [experimentId], kind);
  const byProduct = new Map<string, HeatRow>();
  for (const r of rows) {
    if (!byProduct.has(r.product_id)) {
      byProduct.set(r.product_id, { product_id: r.product_id, issuer: r.issuer, product_name: r.product_name, cells: {} });
    }
    const row = byProduct.get(r.product_id)!;
    const cell = (row.cells[r.term] ??= { ame_pp: null, lpm_pp: null, p_value: null });
    if (r.model_version === "afi24_multi_ame") cell.ame_pp = +r.estimate;
    else {
      cell.lpm_pp = +r.estimate;
      cell.p_value = num(r.p_value);
    }
  }
  return [...byProduct.values()];
}

export async function getShareOfModel(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app") {
  return (await q<any>(
    `select s.product_id, p.issuer, p.product_name, round(100 * s.share_of_model, 1)::float as share_pct
       from afi.v_share_of_model s join afi.products p using (product_id)
      where s.experiment_id = $1 and s.share_of_model > 0
      order by s.share_of_model desc limit 10`, [experimentId], kind)).map(r => ({ ...r, share_pct: +r.share_pct }));
}

export async function getPricing(target = DEFAULT_TARGET, kind: "app" | "mcp" = "app") {
  const [position, history, peers, alerts] = await Promise.all([
    q<any>(`select * from afi.pricing_position_daily where target_product_id = $1 order by snapshot_date desc limit 1`, [target], kind),
    q<any>(`select to_char(snapshot_date, 'YYYY-MM-DD') as d, gap_to_median_bps, target_apr_min, peer_median_apr_min, is_highest_rate
              from afi.pricing_position_daily where target_product_id = $1
             order by snapshot_date desc limit 60`, [target], kind),
    q<any>(`select p.product_id, p.issuer, p.product_name, a.purchase_apr_min, a.purchase_apr_max,
                   to_char(a.observation_date, 'YYYY-MM-DD') as observed, a.source_url, a.verified_by
              from afi.v_latest_product_attributes a join afi.products p using (product_id)
             where p.product_group = 'flat_cash_back' order by a.purchase_apr_min`, [], kind),
    // emailed_at is read via to_jsonb so the query still works before migration
    // 012 adds the column (to_jsonb simply omits a missing key, yielding null).
    q<any>(`select a.alert_id, to_char(a.snapshot_date, 'YYYY-MM-DD') as d, a.alert_type, a.severity, a.message, a.owner,
                   a.decision_authority, a.status, a.created_at,
                   (to_jsonb(a) ->> 'emailed_at') as emailed_at
              from afi.pricing_alerts a where a.target_product_id = $1
             order by a.created_at desc limit 20`, [target], kind)
  ]);
  const p = position[0];
  return {
    hasMonitor: history.length > 0,
    position: p ? {
      date: String(p.snapshot_date instanceof Date ? p.snapshot_date.toISOString().slice(0, 10) : p.snapshot_date),
      target: +p.target_apr_min, median: +p.peer_median_apr_min, lowest: +p.peer_lowest_apr_min, highest: +p.peer_highest_apr_min,
      gap: +p.gap_to_median_bps, gapLowest: +p.gap_to_lowest_bps, rank: +p.target_rank_low_to_high, peers: +p.peer_count,
      isHighest: !!p.is_highest_rate, change: p.gap_change_bps === null ? null : +p.gap_change_bps, route: p.route as string
    } : null,
    history: history.reverse().map(h => ({ d: h.d, gap: +h.gap_to_median_bps, target: +h.target_apr_min, median: +h.peer_median_apr_min, highest: !!h.is_highest_rate })),
    peers: peers.map(x => ({ ...x, purchase_apr_min: +x.purchase_apr_min, purchase_apr_max: x.purchase_apr_max === null ? null : +x.purchase_apr_max })),
    alerts
  };
}

export async function getActions() {
  const [actions, metrics] = await Promise.all([
    q<any>(`select a.action_id, a.experiment_id, a.finding, a.recommended_action, a.hypothesis, a.primary_metric,
                   a.guardrail_metric, a.risk, a.evidence, a.evidence_strength, a.confidence, a.fidelity_passed,
                   a.route, a.status, a.next_experiment, a.prompt_version, a.control_checks, a.review_url, a.created_at,
                   (select json_agg(json_build_object('decision', r.decision, 'reason_code', r.reason_code,
                            'comment', r.comment, 'reviewer', r.reviewer, 'at', r.created_at) order by r.created_at)
                      from afi.action_reviews r where r.action_id = a.action_id) as reviews
              from afi.proposed_actions a order by a.created_at desc limit 20`),
    q<any>(`select * from afi.v_feedback_metrics order by prompt_version`)
  ]);
  return { actions, metrics };
}

export async function getGovernance() {
  const [prompts, audit, unmapped, roles] = await Promise.all([
    q<any>(`select prompt_name, version, status, approved_by, approved_at, change_reason, created_at
              from afi.prompt_versions order by prompt_name, created_at`),
    q<any>(`select event_id, occurred_at, actor, event_type, entity_type, entity_id, n8n_execution_id
              from afi.audit_events order by event_id desc limit 40`),
    q<any>(`select * from afi.v_unmapped_mentions_summary limit 12`),
    q<any>(`select r.rolname,
                   has_table_privilege(r.rolname, 'afi.prompt_versions', 'UPDATE') as can_edit_prompts,
                   has_table_privilege(r.rolname, 'afi.product_attributes', 'INSERT') as can_write_rates,
                   has_table_privilege(r.rolname, 'afi.audit_events', 'DELETE') as can_delete_audit,
                   has_table_privilege(r.rolname, 'afi.experiment_requests', 'INSERT') as can_submit_requests
              from pg_roles r where r.rolname in ('afi_n8n','afi_app','afi_mcp_readonly') order by 1`)
  ]);
  return { prompts, audit, unmapped, roles };
}

export async function getRequests() {
  return q<any>(
    `select r.request_id, r.request_text, r.model_name, r.runs_per_cell, r.status, r.status_reason, r.created_at, r.updated_at,
            e.experiment_id, e.planned_runs,
            (select count(*) from afi.experiment_runs x where x.experiment_id = e.experiment_id and x.status = 'COMPLETE')::int as complete,
            (select count(*) from afi.experiment_runs x where x.experiment_id = e.experiment_id and x.status in ('ERROR','SKIPPED'))::int as failed,
            (select count(*) from afi.proposed_actions a where a.experiment_id = e.experiment_id)::int as proposals,
            (select json_agg(json_build_object('type', j.job_type, 'status', j.status, 'at', j.created_at) order by j.created_at desc)
               from afi.workflow_jobs j where j.params->>'experiment_id' = e.experiment_id) as jobs
       from afi.experiment_requests r
       left join afi.experiments e on e.request_id = r.request_id
      order by r.created_at desc limit 12`);
}

export async function getProducts() {
  return q<any>(`select product_id, issuer, product_name from afi.products
                  where is_tracked and product_id <> 'other_untracked' and product_group = 'flat_cash_back' order by issuer`);
}

// ---------- orchestration ----------
// Map audit event types to the four n8n workflows. Prompt-registry events
// (PROMPT_*) are governance actions, not workflow runs, so they are excluded
// here and surfaced on the Governance page instead.
export const WORKFLOW_EVENTS: Record<string, string[]> = {
  AFI_01: ["REQUEST_PROCEED", "REQUEST_REJECTED", "REQUEST_NEEDS_CLARIFICATION", "FACTORIAL_EXPANDED"],
  AFI_02: ["RUN_COMPLETE", "RUN_ERROR", "RUN_MANUAL_RECOVERY", "EXPERIMENT_COMPLETED"],
  AFI_03: ["ACTION_PROPOSED", "ACTION_REVIEWED"],
  AFI_04: ["PRICING_MONITOR_RUN"],
};

export type WorkflowCard = {
  id: string;
  name: string;
  trigger: string;
  lastActivity: string | null;
  events24h: number;
  queued: number;
  status: "active" | "idle" | "never";
};

export async function getOrchestration(kind: "app" | "mcp" = "app") {
  const [eventAgg, queuedReq, queuedJobs, jobs, requests, timeline, unmapped] = await Promise.all([
    q<any>(`select event_type, max(occurred_at) as last,
                   count(*) filter (where occurred_at > now() - interval '24 hours')::int as c24
              from afi.audit_events group by event_type`, [], kind),
    q<any>(`select count(*)::int c from afi.experiment_requests where status in ('QUEUED','VALIDATING')`, [], kind),
    q<any>(`select job_type, count(*)::int c from afi.workflow_jobs where status in ('QUEUED','PENDING','DISPATCHED') group by job_type`, [], kind),
    q<any>(`select job_id, job_type, status, to_char(created_at,'YYYY-MM-DD HH24:MI') as created_at, dispatched_execution_id,
                   (status in ('QUEUED','DISPATCHED') and created_at > now() - interval '24 hours') as live
              from afi.workflow_jobs
             order by live desc, created_at desc limit 20`, [], kind),
    q<any>(`select request_id, request_text, status, to_char(created_at,'YYYY-MM-DD HH24:MI') as created_at
              from afi.experiment_requests order by created_at desc limit 20`, [], kind),
    q<any>(`select event_id, event_type, entity_type, entity_id, to_char(occurred_at,'YYYY-MM-DD HH24:MI') as occurred_at, actor, n8n_execution_id
              from afi.audit_events order by occurred_at desc limit 50`, [], kind),
    q<any>(`select distinct event_type from afi.audit_events`, [], kind),
  ]);

  const now = Date.now();
  const lastByType = new Map<string, Date | null>(eventAgg.map((r: any) => [r.event_type, r.last ? new Date(r.last) : null]));
  const c24ByType = new Map<string, number>(eventAgg.map((r: any) => [r.event_type, +r.c24]));

  const jobCountByType = new Map<string, number>(queuedJobs.map((r: any) => [r.job_type, +r.c]));
  const META: Record<string, { name: string; trigger: string; jobTypes: string[]; usesRequests?: boolean }> = {
    AFI_01: { name: "AFI 01 Intake", trigger: "Schedule poll (1 min)", jobTypes: [], usesRequests: true },
    AFI_02: { name: "AFI 02 Measurement", trigger: "Schedule poll (1 min)", jobTypes: ["RUN_BATCH"] },
    AFI_03: { name: "AFI 03 Strategic Action", trigger: "Schedule poll (1 min)", jobTypes: ["PROPOSE_ACTION"] },
    AFI_04: { name: "AFI 04 Pricing Monitor", trigger: "Daily schedule", jobTypes: ["PRICING_MONITOR"] },
  };

  const cards: WorkflowCard[] = Object.entries(WORKFLOW_EVENTS).map(([id, types]) => {
    const lasts = types.map((t) => lastByType.get(t)).filter((d): d is Date => !!d);
    const last = lasts.length ? new Date(Math.max(...lasts.map((d) => d.getTime()))) : null;
    const events24h = types.reduce((s, t) => s + (c24ByType.get(t) ?? 0), 0);
    const meta = META[id];
    const queued = (meta.usesRequests ? +queuedReq[0].c : 0) + meta.jobTypes.reduce((s, jt) => s + (jobCountByType.get(jt) ?? 0), 0);
    const status: WorkflowCard["status"] = !last ? "never" : now - last.getTime() < 24 * 3600 * 1000 ? "active" : "idle";
    return {
      id,
      name: meta.name,
      trigger: meta.trigger,
      lastActivity: last ? last.toISOString().slice(0, 16).replace("T", " ") + "Z" : null,
      events24h,
      queued,
      status,
    };
  });

  const mappedTypes = new Set(Object.values(WORKFLOW_EVENTS).flat());
  const unmappedTypes = unmapped.map((r: any) => r.event_type).filter((t: string) => !mappedTypes.has(t));

  return { cards, jobs, requests, timeline, unmappedTypes };
}

// ---------- agent trace ----------
export async function getAgentSummary(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app") {
  const [prompts, runAgg, obs, actions] = await Promise.all([
    q<any>(`select prompt_name, version, status from afi.prompt_versions where status = 'ACTIVE'`, [], kind),
    q<any>(`select
              count(*)::int as total,
              count(*) filter (where status = 'COMPLETE')::int as complete,
              count(*) filter (where status = 'ERROR')::int as errored,
              avg((select sum((v.value->>'total_tokens')::numeric) from jsonb_each(r.token_usage) v
                   where jsonb_typeof(v.value) = 'object' and v.value ? 'total_tokens'))::numeric as avg_tokens,
              avg(case when r.token_usage -> 'recommendation' ? 'total_tokens' then (r.token_usage->'recommendation'->>'total_tokens')::numeric end) as avg_rec_tokens,
              avg(case when r.token_usage -> 'extraction' ? 'total_tokens' then (r.token_usage->'extraction'->>'total_tokens')::numeric end) as avg_ext_tokens
            from afi.experiment_runs r where r.experiment_id = $1 and r.status in ('COMPLETE','ERROR','SKIPPED')`, [experimentId], kind),
    q<any>(`select
              count(*)::int as obs,
              count(*) filter (where claim_check_status in ('MATCH','NOT_APPLICABLE'))::int as claim_ok,
              count(*) filter (where claim_check_status = 'MISMATCH')::int as claim_bad
            from afi.run_product_observations o join afi.experiment_runs r using (run_id)
            where r.experiment_id = $1 and r.status = 'COMPLETE'`, [experimentId], kind),
    q<any>(`select count(*)::int as total,
                   count(*) filter (where fidelity_passed)::int as fidelity_ok,
                   count(*) filter (where control_checks ? 'usage')::int as with_usage,
                   avg((control_checks->'usage'->>'total_tokens')::numeric)
                     filter (where control_checks ? 'usage') as avg_usage_tokens
              from afi.proposed_actions`, [], kind),
  ]);
  const activeVersion = (name: string) => prompts.find((p: any) => p.prompt_name === name)?.version ?? null;
  const ra = runAgg[0];
  const ob = obs[0];
  const ac = actions[0];
  const total = +ra.total, complete = +ra.complete;
  return {
    recommendation: {
      model: "gpt-5.4-nano",
      prompt_version: activeVersion("recommendation_agent"),
      runs: total,
      success_rate: total ? complete / total : null,
      avg_tokens: ra.avg_rec_tokens !== null ? Math.round(+ra.avg_rec_tokens) : null,
      pass_rate: null as number | null,
      pass_label: "Contract pass",
    },
    extractor: {
      model: "gpt-5.4-nano",
      prompt_version: activeVersion("visibility_extractor"),
      runs: +ob.obs,
      success_rate: total ? complete / total : null,
      avg_tokens: ra.avg_ext_tokens !== null ? Math.round(+ra.avg_ext_tokens) : null,
      pass_rate: +ob.obs ? (+ob.claim_ok) / (+ob.obs) : null,
      pass_label: "Claim check pass",
    },
    strategic: {
      model: "gpt-5.4-mini",
      prompt_version: activeVersion("strategic_action_agent"),
      runs: +ac.total,
      success_rate: null as number | null,
      // Tokens only if the proposal's control_checks carries a usage object;
      // otherwise the agent call predates token logging.
      avg_tokens: +ac.with_usage > 0 && ac.avg_usage_tokens !== null ? Math.round(+ac.avg_usage_tokens) : null,
      avg_tokens_note: +ac.with_usage > 0 ? undefined : "Not recorded (agent call predates token logging)",
      pass_rate: +ac.total ? (+ac.fidelity_ok) / (+ac.total) : null,
      pass_label: "Numeric fidelity pass",
    },
  };
}

// Options for the run/proposal picker in the trace explorer.
export async function getTraceOptions(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app") {
  const [runs, proposals] = await Promise.all([
    q<any>(`select run_id, cell_id, status, rec_prompt_version
              from afi.experiment_runs where experiment_id = $1 and status in ('COMPLETE','ERROR','SKIPPED')
             order by cell_id, replicate limit 40`, [experimentId], kind),
    q<any>(`select action_id, to_char(created_at,'YYYY-MM-DD HH24:MI') as created_at, status, evidence_strength
              from afi.proposed_actions order by created_at desc limit 20`, [], kind),
  ]);
  return { runs, proposals };
}

export async function getRunTrace(runId: string, kind: "app" | "mcp" = "app") {
  const rows = await q<any>(
    `select r.run_id, r.cell_id, r.f_apr, r.f_simple, r.f_fee, r.f_rewards, r.rec_prompt_version, r.ext_prompt_version,
            r.model_name, r.status, r.attempt_count, r.error_message, r.raw_response, r.extraction_json, r.prompt_text, r.token_usage,
            (select json_agg(json_build_object('product_id', o.product_id, 'recommended', o.recommended,
                     'rank_position', o.rank_position, 'claim_check_status', o.claim_check_status, 'stated_apr_text', o.stated_apr_text) order by o.rank_position)
               from afi.run_product_observations o where o.run_id = r.run_id) as observations
       from afi.experiment_runs r where r.run_id = $1`, [runId], kind);
  return rows[0] ?? null;
}

export async function getProposalTrace(actionId: string, kind: "app" | "mcp" = "app") {
  const rows = await q<any>(
    `select a.action_id, a.experiment_id, a.agent_model, a.prompt_version, a.finding, a.recommended_action, a.hypothesis,
            a.primary_metric, a.guardrail_metric, a.risk, a.evidence, a.evidence_strength, a.confidence, a.fidelity_passed,
            a.route, a.status, a.control_checks, to_char(a.created_at,'YYYY-MM-DD HH24:MI') as created_at,
            (select json_agg(json_build_object('decision', rv.decision, 'reason_code', rv.reason_code, 'comment', rv.comment,
                     'reviewer', rv.reviewer, 'at', rv.created_at) order by rv.created_at)
               from afi.action_reviews rv where rv.action_id = a.action_id) as reviews
       from afi.proposed_actions a where a.action_id = $1`, [actionId], kind);
  return rows[0] ?? null;
}

// Decision-memory items (R*) available to retrieve into a proposal prompt.
export async function getDecisionMemory(kind: "app" | "mcp" = "app") {
  return q<any>(
    `select to_char(reviewed_at,'YYYY-MM-DD') as reviewed_at, decision, reason_code, recommended_action, prompt_version
       from afi.v_review_history order by reviewed_at desc limit 10`, [], kind);
}

// ---------- unit economics ----------
export async function getEconomics(experimentId = PRIMARY_EXPERIMENT, kind: "app" | "mcp" = "app") {
  const [agg, byCall, approvals, experiments] = await Promise.all([
    q<any>(`select
              count(*)::int as runs,
              count(*) filter (where attempt_count > 1)::int as retries,
              (select count(*) from afi.experiment_runs where experiment_id = $1 and status = 'SKIPPED')::int as skipped
            from afi.experiment_runs where experiment_id = $1 and status = 'COMPLETE'`, [experimentId], kind),
    q<any>(`select v.key as call,
                   sum((v.value->>'total_tokens')::numeric) as total,
                   sum((v.value->>'prompt_tokens')::numeric) as prompt,
                   sum((v.value->>'completion_tokens')::numeric) as completion
              from afi.experiment_runs r, jsonb_each(r.token_usage) v
             where r.experiment_id = $1 and r.status = 'COMPLETE'
               and jsonb_typeof(v.value) = 'object' and v.value ? 'total_tokens'
             group by v.key order by 2 desc`, [experimentId], kind),
    q<any>(`select count(*)::int c from afi.action_reviews where decision = 'APPROVE'`, [], kind),
    q<any>(`select count(distinct experiment_id)::int c from afi.experiment_runs where status = 'COMPLETE'`, [], kind),
  ]);
  const byCallClean = byCall.map((r: any) => ({
    call: r.call,
    total: +r.total,
    prompt: +r.prompt,
    completion: +r.completion,
  }));
  const totalTokens = byCallClean.reduce((s: number, r: any) => s + r.total, 0);
  const totalPrompt = byCallClean.reduce((s: number, r: any) => s + r.prompt, 0);
  const totalCompletion = byCallClean.reduce((s: number, r: any) => s + r.completion, 0);
  return {
    runs: +agg[0].runs,
    retries: +agg[0].retries,
    skipped: +agg[0].skipped,
    approvedDecisions: +approvals[0].c,
    experimentsRun: +experiments[0].c,
    byCall: byCallClean,
    totalTokens,
    totalPrompt,
    totalCompletion,
  };
}

// Decision memory for the chat context pack and the agent retrieval panel.
export async function getReviewHistory(kind: "app" | "mcp" = "app") {
  return q<any>(
    `select to_char(reviewed_at,'YYYY-MM-DD') as reviewed_at, target_product_id, experiment_id,
            evidence_strength, recommended_action, decision, reason_code, reviewer_comment, prompt_version
       from afi.v_review_history order by reviewed_at desc limit 10`, [], kind);
}

// ---------- APR Outlook (migration 010) ----------
export type AprOutlook = {
  hasRate: boolean;
  target: { product_id: string; issuer: string; product_name: string; apr_min: number; margin: number } | null;
  primeNow: { value: number; date: string } | null;
  passthrough: { beta: number; ciLow: number; ciHigh: number; r2: number; nQuarters: number; window: string } | null;
  nextQuarter: { quarter: string; point: number; lo80: number; hi80: number } | null;
  scenarios: {
    scenario: string;
    label: string;
    points: { date: string; apr: number; rank: number; n: number }[];
  }[];
  peerMedianByDate: { date: string; median: number }[];
  rankByScenarioDate: { date: string; HOLD: number | null; CUT_25: number | null; HIKE_25: number | null; n: number }[];
  overallRank: { rank: number; n: number } | null;
  industry: { quarter: string; actual: number | null; point: number | null; lo80: number | null; hi80: number | null; lo95: number | null; hi95: number | null }[];
  backtest: { model: string; horizon_q: number; mae: number; rmse: number; skill_vs_naive: number; n_origins: number }[];
};

export async function getAprOutlook(target = DEFAULT_TARGET, kind: "app" | "mcp" = "app"): Promise<AprOutlook> {
  const [marginRows, prime, pt, forecast, scen, backtest, history] = await Promise.all([
    q<any>(`select product_id, issuer, product_name, purchase_apr_min, margin, prime_at_observation
              from afi.v_card_margins where product_id = $1`, [target], kind),
    q<any>(`select value, to_char(obs_date,'YYYY-MM-DD') as d from afi.macro_series
             where series_id = 'DPRIME' order by obs_date desc limit 1`, [], kind),
    q<any>(`select beta, ci_low, ci_high, r2, n_quarters, window_label from afi.rate_passthrough where id = 1`, [], kind),
    q<any>(`select to_char(quarter,'YYYY-MM-DD') as q, point, lo80, hi80, lo95, hi95
              from afi.industry_apr_forecast order by quarter`, [], kind),
    q<any>(`select scenario, label, to_char(decision_date,'YYYY-MM-DD') as d, apr_projected, rank_highest
              from afi.v_apr_scenarios where product_id = $1 order by decision_date, scenario`, [target], kind),
    q<any>(`select model, horizon_q, mae, rmse, skill_vs_naive, n_origins from afi.forecast_backtest
             order by horizon_q, mae`, [], kind),
    q<any>(`select to_char(obs_date,'YYYY-MM-DD') as d, value from afi.macro_series
             where series_id = 'TERMCBCCALLNS' and obs_date >= '2015-01-01' order by obs_date`, [], kind),
  ]);

  const m = marginRows[0];
  const hasRate = !!m;

  // Peer median projected APR per FOMC date (for a dashed reference line).
  let peerMedianByDate: { date: string; median: number }[] = [];
  if (hasRate) {
    const med = await q<any>(
      `select to_char(decision_date,'YYYY-MM-DD') as d,
              percentile_cont(0.5) within group (order by apr_projected) as median
         from afi.v_apr_scenarios where scenario = 'HOLD' group by decision_date order by decision_date`,
      [], kind
    );
    peerMedianByDate = med.map((r: any) => ({ date: r.d, median: +Number(r.median).toFixed(3) }));
  }

  // Group scenario rows into one series per scenario.
  const byScen = new Map<string, { scenario: string; label: string; points: { date: string; apr: number; rank: number; n: number }[] }>();
  const nByDate = new Map<string, number>();
  for (const r of scen) {
    let s = byScen.get(r.scenario);
    if (!s) {
      s = { scenario: r.scenario, label: r.label, points: [] };
      byScen.set(r.scenario, s);
    }
    s.points.push({ date: r.d, apr: +r.apr_projected, rank: +r.rank_highest, n: 0 });
  }
  // n (products ranked) per date: count distinct products in HOLD at that date.
  const nRows = hasRate
    ? await q<any>(`select to_char(decision_date,'YYYY-MM-DD') as d, count(distinct product_id)::int as n
                      from afi.v_apr_scenarios where scenario = 'HOLD' group by decision_date`, [], kind)
    : [];
  for (const r of nRows) nByDate.set(r.d, +r.n);
  for (const s of byScen.values()) for (const p of s.points) p.n = nByDate.get(p.date) ?? 0;

  const order = ["HOLD", "CUT_25", "HIKE_25"];
  const scenarios = order.filter((o) => byScen.has(o)).map((o) => byScen.get(o)!);

  // Rank table: by date, rank under each scenario (they are equal because every
  // card shifts one-for-one, which is the point we make in the callout).
  const dates = [...new Set(scen.map((r: any) => r.d))].sort();
  const rankByScenarioDate = dates.map((d) => {
    const pick = (sc: string) => scen.find((r: any) => r.d === d && r.scenario === sc);
    return {
      date: d,
      HOLD: pick("HOLD") ? +pick("HOLD").rank_highest : null,
      CUT_25: pick("CUT_25") ? +pick("CUT_25").rank_highest : null,
      HIKE_25: pick("HIKE_25") ? +pick("HIKE_25").rank_highest : null,
      n: nByDate.get(d) ?? 0,
    };
  });

  const holdRanks = rankByScenarioDate.map((r) => r.HOLD).filter((x): x is number => x !== null);
  const overallRank = hasRate && holdRanks.length ? { rank: Math.max(...holdRanks), n: rankByScenarioDate[0]?.n ?? 0 } : null;

  const industry: AprOutlook["industry"] = history.map((h: any) => ({ quarter: h.d, actual: +h.value, point: null, lo80: null, hi80: null, lo95: null, hi95: null }));
  for (const f of forecast) {
    industry.push({ quarter: f.q, actual: null, point: +f.point, lo80: +f.lo80, hi80: +f.hi80, lo95: +f.lo95, hi95: +f.hi95 });
  }

  return {
    hasRate,
    target: hasRate ? { product_id: m.product_id, issuer: m.issuer, product_name: m.product_name, apr_min: +m.purchase_apr_min, margin: +m.margin } : null,
    primeNow: prime[0] ? { value: +prime[0].value, date: prime[0].d } : null,
    passthrough: pt[0] ? { beta: +pt[0].beta, ciLow: +pt[0].ci_low, ciHigh: +pt[0].ci_high, r2: +pt[0].r2, nQuarters: +pt[0].n_quarters, window: pt[0].window_label } : null,
    nextQuarter: forecast[0] ? { quarter: forecast[0].q, point: +forecast[0].point, lo80: +forecast[0].lo80, hi80: +forecast[0].hi80 } : null,
    scenarios,
    peerMedianByDate,
    rankByScenarioDate,
    overallRank,
    industry,
    backtest: backtest.map((b: any) => ({ model: b.model, horizon_q: +b.horizon_q, mae: +b.mae, rmse: +b.rmse, skill_vs_naive: +b.skill_vs_naive, n_origins: +b.n_origins })),
  };
}

// ---------- executive briefing (landing page) ----------
export type BriefingEffect = { term: string; label: string; pp: number };
export type Briefing = {
  target: { product_id: string; issuer: string; product_name: string; label: string; evidence: Evidence };
  rate_pct: number;
  recommended: number;
  runs: number;
  best: { rate_pct: number; label: string; ci_low_pct: number; ci_high_pct: number } | null;
  rateSpark: number[];
  gapBps: number | null;
  rank: number | null;
  peers: number | null;
  isHighest: boolean;
  aprMin: number | null;
  costPerExperiment: number;
  topEffects: BriefingEffect[];
  bottomEffect: BriefingEffect | null;
  openAlert: { alert_type: string; message: string; owner: string } | null;
  pendingReview: { action_id: string; finding: string; route: string } | null;
  workflows: { id: string; name: string; status: "active" | "idle" | "never" }[];
  lastMonitorRun: string | null;
  lastAlertEmail: string | null;
  nextFomc: string | null;
  pendingReviews: number;
};

const BRIEFING_EFFECT_LABEL: Record<string, string> = {
  f_simple: "simplicity",
  f_fee: "no annual fee",
  f_rewards: "rewards maximization",
  f_apr: "APR importance",
};

export async function getBriefing(target = DEFAULT_TARGET, kind: "app" | "mcp" = "app"): Promise<Briefing | null> {
  const ctx = await getTargetContext(target, PRIMARY_EXPERIMENT, kind);
  if (!ctx) return null;

  const [ev, pricing, models, econ, orch, fomc, pendingRows] = await Promise.all([
    getEvidence(ctx.product_id, PRIMARY_EXPERIMENT, kind),
    getPricing(ctx.product_id, kind),
    getModelComparison(ctx.product_id, PRIMARY_EXPERIMENT, kind),
    getEconomics(PRIMARY_EXPERIMENT, kind),
    getOrchestration(kind),
    q<any>(`select to_char(min(decision_date),'YYYY-MM-DD') as next from afi.fomc_calendar
             where decision_date >= (now() at time zone 'America/Phoenix')::date`, [], kind).catch(() => [{ next: null }]),
    q<any>(`select action_id, finding, route from afi.proposed_actions where status = 'PENDING_REVIEW' order by created_at desc limit 1`, [], kind),
  ]);
  if (!ev) return null;

  // Model cost of the primary experiment at default list-price assumptions.
  const costPerExperiment = (econ.totalPrompt / 1_000_000) * 0.2 + (econ.totalCompletion / 1_000_000) * 1.25;

  const best = [...ev.cells].sort((a, b) => b.rate_pct - a.rate_pct)[0] ?? null;
  const rateSpark = [...ev.cells]
    .sort((a, b) => a.rate_pct - b.rate_pct)
    .map((c) => c.rate_pct);

  const withEffect = models
    .filter((m) => m.ame_pp !== null)
    .map((m) => ({ term: m.term, label: BRIEFING_EFFECT_LABEL[m.term] ?? m.term, pp: m.ame_pp as number }));
  const sortedEffects = [...withEffect].sort((a, b) => b.pp - a.pp);
  const topEffects = sortedEffects.filter((e) => e.pp > 0).slice(0, 2);
  const bottomEffect = sortedEffects.length ? sortedEffects[sortedEffects.length - 1] : null;

  const openAlert = (pricing.alerts as any[]).find((a) => a.status === "OPEN") ?? null;
  const lastAlertEmail = (pricing.alerts as any[]).map((a) => a.emailed_at).filter(Boolean).sort().at(-1) ?? null;

  const pos = pricing.position;

  return {
    target: { product_id: ctx.product_id, issuer: ctx.issuer, product_name: ctx.product_name, label: ctx.label, evidence: ctx.evidence },
    rate_pct: ev.overall.rate_pct,
    recommended: ev.overall.recommended,
    runs: ev.overall.runs,
    best: best ? { rate_pct: best.rate_pct, label: best.profile, ci_low_pct: best.ci_low_pct, ci_high_pct: best.ci_high_pct } : null,
    rateSpark,
    gapBps: pos ? pos.gap : null,
    rank: pos ? pos.rank : null,
    peers: pos ? pos.peers : null,
    isHighest: !!pos?.isHighest,
    aprMin: pos ? pos.target : null,
    costPerExperiment,
    topEffects,
    bottomEffect,
    openAlert: openAlert ? { alert_type: openAlert.alert_type, message: openAlert.message, owner: openAlert.owner } : null,
    pendingReview: pendingRows[0] ? { action_id: pendingRows[0].action_id, finding: pendingRows[0].finding, route: pendingRows[0].route } : null,
    workflows: orch.cards.map((c: any) => ({ id: c.id, name: c.name, status: c.status })),
    lastMonitorRun: orch.cards.find((c: any) => c.id === "AFI_04")?.lastActivity ?? null,
    lastAlertEmail,
    nextFomc: fomc[0]?.next ?? null,
    pendingReviews: pendingRows.length,
  };
}

// ---------- system health (/governance + /api/health) ----------
export type SystemHealth = {
  dbLatencyMs: number | null;
  workflows: { id: string; name: string; last: string | null }[];
  lastMonitorRun: string | null;
  cronScheduled: boolean;
  emailConfigured: boolean;
  aiConfigured: boolean;
  commit: string;
};

export async function getSystemHealth(kind: "app" | "mcp" = "app"): Promise<SystemHealth> {
  const t0 = Date.now();
  await q(`select 1`, [], kind);
  const dbLatencyMs = Date.now() - t0;

  const [events, cron] = await Promise.all([
    q<any>(`select event_type, max(occurred_at) as last from afi.audit_events group by event_type`, [], kind),
    // The app role cannot read cron.job; detect the pg_cron extension instead.
    q<any>(`select count(*)::int c from pg_extension where extname = 'pg_cron'`, [], kind).catch(() => [{ c: 0 }]),
  ]);
  const lastByType = new Map<string, Date | null>(events.map((r: any) => [r.event_type, r.last ? new Date(r.last) : null]));
  const META: Record<string, string> = { AFI_01: "AFI 01 Intake", AFI_02: "AFI 02 Measurement", AFI_03: "AFI 03 Strategic Action", AFI_04: "AFI 04 Pricing Monitor" };
  const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 16).replace("T", " ") + "Z" : null);
  const workflows = Object.entries(WORKFLOW_EVENTS).map(([id, types]) => {
    const lasts = types.map((ty) => lastByType.get(ty)).filter((d): d is Date => !!d);
    const last = lasts.length ? new Date(Math.max(...lasts.map((d) => d.getTime()))) : null;
    return { id, name: META[id], last: iso(last) };
  });

  return {
    dbLatencyMs,
    workflows,
    lastMonitorRun: workflows.find((w) => w.id === "AFI_04")?.last ?? null,
    cronScheduled: +cron[0].c > 0,
    emailConfigured: !!process.env.RESEND_API_KEY,
    aiConfigured: !!(process.env.ASU_AI_API_KEY && process.env.ASU_AI_BASE_URL),
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
  };
}
