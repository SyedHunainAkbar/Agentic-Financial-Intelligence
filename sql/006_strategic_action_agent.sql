-- =====================================================================
-- Migration 006: Strategic Action Agent (evidence -> proposal -> human)
--  * AFI 24 inference results (Firth logistic, v2 primary sample, 233 runs)
--  * afi.get_action_evidence(): deterministic evidence pack with IDs
--  * afi.record_proposed_action(): stores the structured proposal
--  * strategic_action_agent v1 prompt (human approved)
-- =====================================================================

alter table afi.proposed_actions add column if not exists finding          text;
alter table afi.proposed_actions add column if not exists hypothesis       text;
alter table afi.proposed_actions add column if not exists primary_metric   text;
alter table afi.proposed_actions add column if not exists guardrail_metric text;
alter table afi.proposed_actions add column if not exists risk             text;
alter table afi.proposed_actions add column if not exists control_checks   jsonb;
alter table afi.proposed_actions add column if not exists n8n_execution_id text;

insert into afi.factor_effects
  (experiment_id, product_id, term, estimate, std_error, ci_low, ci_high, p_value, method, model_version)
select 'EXP_20261123_1529_4f073c', 'capone_quicksilver', v.term, v.estimate, v.se, v.lo, v.hi, v.p, v.method, 'afi24_v1'
  from (values
  ('f_apr', -0.6366, 0.5629, -1.7401, 0.4667, 0.2581, 'firth_logit_main'),
  ('f_simple', 4.2750, 1.4280, 1.4761, 7.0740, 0.0028, 'firth_logit_main'),
  ('f_fee', 1.8285, 0.6135, 0.6261, 3.0309, 0.0029, 'firth_logit_main'),
  ('f_rewards', -3.1314, 0.8796, -4.8536, -1.4073, 0.0004, 'firth_logit_main'),
  ('f_apr:f_simple', -2.0863, 1.9763, -5.9522, 1.7873, 0.2911, 'firth_logit_2way'),
  ('f_apr:f_fee', -4.1530, 1.5981, -7.2644, -1.0208, 0.0094, 'firth_logit_2way'),
  ('f_apr:f_rewards', -0.0216, 1.8832, -3.7132, 3.6695, 0.9908, 'firth_logit_2way'),
  ('f_simple:f_fee', -2.8124, 2.6818, -8.1117, 2.4439, 0.2943, 'firth_logit_2way'),
  ('f_simple:f_rewards', -4.3733, 2.1785, -8.5172, -0.1036, 0.0447, 'firth_logit_2way'),
  ('f_fee:f_rewards', -3.6544, 2.1534, -7.8240, 0.5662, 0.0897, 'firth_logit_2way')
  ) as v(term, estimate, se, lo, hi, p, method)
 where exists (select 1 from afi.experiments where experiment_id = 'EXP_20261123_1529_4f073c')
on conflict (experiment_id, product_id, term, model_version) do nothing;

insert into afi.factor_effects (experiment_id, product_id, term, estimate, method, model_version)
select 'EXP_20261123_1529_4f073c', 'capone_quicksilver', v.term, v.estimate, v.method, 'afi24_v1_ame'
  from (values
  ('f_apr', -3.6, 'ame_pp_main'),
  ('f_simple', 17.4, 'ame_pp_main'),
  ('f_fee', 10.5, 'ame_pp_main'),
  ('f_rewards', -15.7, 'ame_pp_main')
  ) as v(term, estimate, method)
 where exists (select 1 from afi.experiments where experiment_id = 'EXP_20261123_1529_4f073c')
on conflict (experiment_id, product_id, term, model_version) do nothing;

create or replace function afi.wilson_bound(k numeric, n numeric, upper boolean)
returns numeric language sql immutable as $$
  select case when n = 0 then null else
    greatest(0, least(1,
      ((k/n) + 1.9208/n + (case when upper then 1 else -1 end)
        * 1.96 * sqrt((k/n)*(1-k/n)/n + 0.9604/(n*n))) / (1 + 3.8416/n))) end
$$;

create or replace function afi.get_action_evidence(p_experiment_id text, p_prompt_version text default 'v2')
returns jsonb
language sql stable security definer set search_path = afi, public as $$
with e as (select * from afi.experiments where experiment_id = p_experiment_id),
obs as (
  select r.cell_id, r.f_apr, r.f_simple, r.f_fee, r.f_rewards, o.recommended, o.rank_position
    from afi.experiment_runs r
    join afi.run_product_observations o on o.run_id = r.run_id
    join e on o.product_id = e.target_product_id
   where r.experiment_id = p_experiment_id and r.status = 'COMPLETE'
     and r.rec_prompt_version = p_prompt_version),
overall as (
  select jsonb_build_object('id','E1','type','overall_visibility',
           'runs', count(*), 'recommended', count(*) filter (where recommended),
           'rate_pct', round(100.0 * avg(recommended::int), 1),
           'rank1', count(*) filter (where rank_position = 1),
           'rank2', count(*) filter (where rank_position = 2),
           'rank3', count(*) filter (where rank_position = 3)) j
    from obs),
cells as (
  select jsonb_agg(jsonb_build_object(
           'id', 'C' || cell_id, 'type', 'profile_cell',
           'profile', format('APR %s, simplicity %s, fee sensitivity %s, rewards %s', f_apr, f_simple, f_fee, f_rewards),
           'runs', n, 'recommended', k,
           'rate_pct', round(100.0 * k / n, 1),
           'ci_low_pct', round(100 * afi.wilson_bound(k, n, false), 1),
           'ci_high_pct', round(100 * afi.wilson_bound(k, n, true), 1))
         order by k::numeric / n desc, cell_id) j
    from (select cell_id, f_apr, f_simple, f_fee, f_rewards, count(*) n,
                 count(*) filter (where recommended) k
            from obs group by 1,2,3,4,5) c),
effects as (
  select jsonb_agg(jsonb_build_object(
           'id', 'F_' || replace(m.term, ':', '_x_'), 'type', 'factor_effect', 'term', m.term,
           'odds_ratio', round(exp(m.estimate)::numeric, 2),
           'or_ci_low', round(exp(m.ci_low)::numeric, 2), 'or_ci_high', round(exp(m.ci_high)::numeric, 2),
           'p_value', round(m.p_value::numeric, 3),
           'avg_marginal_effect_pp', a.estimate,
           'method', m.method) order by m.method, m.term) j
    from afi.factor_effects m
    left join afi.factor_effects a
      on a.experiment_id = m.experiment_id and a.term = m.term and a.model_version = 'afi24_v1_ame'
   where m.experiment_id = p_experiment_id and m.model_version = 'afi24_v1'),
pricing as (
  select jsonb_agg(jsonb_build_object(
           'id', 'P_' || a.product_id, 'type', 'verified_pricing',
           'product', p.issuer || ' ' || p.product_name,
           'purchase_apr_min', a.purchase_apr_min, 'purchase_apr_max', a.purchase_apr_max,
           'observation_date', a.observation_date) order by a.purchase_apr_min) j
    from afi.v_latest_product_attributes a join afi.products p using (product_id)),
reviews as (
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', 'R' || rn, 'type', 'prior_review', 'decision', decision, 'reason_code', reason_code,
           'reviewer_comment', reviewer_comment, 'prior_action', recommended_action)), '[]'::jsonb) j
    from (select h.*, row_number() over (order by reviewed_at desc) rn
            from afi.v_review_history h, e
           where h.target_product_id = e.target_product_id
           order by reviewed_at desc limit 5) x)
select jsonb_build_object(
  'experiment_id', p_experiment_id,
  'target_product_id', (select target_product_id from e),
  'prompt_version_analyzed', p_prompt_version,
  'model_note', 'Effects are causal only with respect to prompt wording for one model at one point in time.',
  'evidence', jsonb_build_array((select j from overall))
              || coalesce((select j from cells), '[]'::jsonb)
              || coalesce((select j from effects), '[]'::jsonb)
              || coalesce((select j from pricing), '[]'::jsonb),
  'decision_memory', (select j from reviews))
$$;

create or replace function afi.record_proposed_action(
  p_experiment_id text, p_proposal jsonb, p_checks jsonb,
  p_evidence_strength text, p_route text, p_prompt_version text, p_execution_id text)
returns table (action_id uuid, route text, evidence_strength text, status text)
language plpgsql security definer set search_path = afi, public as $$
declare v_id uuid;
begin
  insert into afi.proposed_actions
    (experiment_id, diagnosis, finding, recommended_action, hypothesis, primary_metric,
     guardrail_metric, risk, evidence, evidence_strength, confidence, fidelity_passed,
     route, next_experiment, agent_model, prompt_version, control_checks, n8n_execution_id)
  values
    (p_experiment_id, p_proposal->>'finding', p_proposal->>'finding', p_proposal->>'proposed_action',
     p_proposal->>'hypothesis', p_proposal->>'primary_metric', p_proposal->>'guardrail_metric',
     p_proposal->>'risk', coalesce(p_proposal->'evidence_ids', '[]'::jsonb), p_evidence_strength,
     least(1, greatest(0, (p_proposal->>'confidence')::numeric)),
     (p_checks->>'fidelity_passed')::boolean, p_route, p_proposal->'next_experiment',
     p_checks->>'model', p_prompt_version, p_checks, p_execution_id)
  returning proposed_actions.action_id into v_id;

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
  values ('n8n', 'ACTION_PROPOSED', 'proposed_action', v_id::text, p_execution_id,
          jsonb_build_object('route', p_route, 'evidence_strength', p_evidence_strength, 'checks', p_checks));

  return query select v_id, p_route, p_evidence_strength, 'PENDING_REVIEW'::text;
end $$;

insert into afi.prompt_versions (prompt_name, version, prompt_text, status, change_reason, approved_by, approved_at)
values ('strategic_action_agent', 'v1',
$p$You are the Strategic Action Analyst for a credit card product team.
You receive an evidence pack from a controlled AI recommendation experiment. Every evidence item has an id.
Propose ONE testable next action that the product team could approve.

Rules:
- Use only the evidence pack. Cite the ids you rely on in evidence_ids.
- Every number you write must appear in the evidence pack exactly as given. Do not compute new numbers.
- Distinguish fact from interpretation. Effects are causal only for prompt wording, not real consumers.
- You may propose a measurement or messaging experiment. You may NOT propose changing APR, fees,
  rewards rates, or any pricing; publishing content; or contacting customers. Those decisions belong to humans.
- If prior reviews (decision_memory) rejected or revised similar actions, address the reviewer's reason.
- If the evidence is weak (wide intervals, few positives), say so in risk and lower confidence.
- approval_required is always true.$p$,
 'ACTIVE', 'Initial version: converts AFI 24 inference into a structured, human approved proposal', 'hunain', now())
on conflict (prompt_name, version) do nothing;

revoke all on function afi.get_action_evidence(text, text) from public;
revoke all on function afi.record_proposed_action(text, jsonb, jsonb, text, text, text, text) from public;
revoke all on function afi.wilson_bound(numeric, numeric, boolean) from public;
grant execute on function afi.get_action_evidence(text, text) to afi_n8n, afi_mcp_readonly, afi_app;
grant execute on function afi.record_proposed_action(text, jsonb, jsonb, text, text, text, text) to afi_n8n;
grant execute on function afi.wilson_bound(numeric, numeric, boolean) to afi_n8n, afi_mcp_readonly, afi_app;
