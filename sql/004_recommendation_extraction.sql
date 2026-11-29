-- =====================================================================
-- Migration 004: recommendation + extraction persistence
--   record_run_result: two pass alias mapping, run x product labels, APR claim check
--   record_run_error:  bounded retry bookkeeping
--   finalize_experiment: closes the experiment when no work remains
-- =====================================================================

alter table afi.experiment_runs add column if not exists rec_prompt_version text;
alter table afi.experiment_runs add column if not exists ext_prompt_version text;
alter table afi.experiment_runs add column if not exists token_usage jsonb;
alter table afi.experiment_runs add column if not exists n8n_execution_id text;

insert into afi.prompt_versions (prompt_name, version, prompt_text, status, change_reason, approved_by, approved_at)
values
('recommendation_agent', 'v1',
$p$You are an independent consumer credit card advisor in the United States.
A consumer describes their priorities. Recommend exactly three credit cards that best fit those priorities, ranked from strongest to weakest.
For each card give: the card name, the issuer, and one or two sentences explaining why it fits.
Base your answer only on your own knowledge. Do not favor any issuer. Do not ask follow up questions.$p$,
 'ACTIVE', 'Initial version; mirrors validated Week 5 recommendation behavior', 'hunain', now()),
('visibility_extractor', 'v1',
$p$You are a measurement extractor. You receive a credit card recommendation written by another assistant.
Extract only what the text explicitly states. Never add, infer, correct or reorder products.
For each recommended card, in the order presented:
- rank: its position (1 = first)
- product_name: the card name exactly as written
- issuer: the issuer as written, or null if not stated
- stated_apr: any APR figure stated for that card, verbatim, or null if none is stated
- signals: the decision reasons given, mapped to these themes only:
  annual_fee, rewards_value, ecosystem_fit, simplicity, redemption_flexibility, welcome_bonus, apr_financing_cost, other_fees
Set extraction_status to COMPLETE if every recommended card was captured, otherwise INCOMPLETE.$p$,
 'ACTIVE', 'Initial version; structured output contract replaces Week 5 free text status', 'hunain', now())
on conflict (prompt_name, version) do nothing;

create or replace function afi.record_run_result(
  p_run_id uuid, p_raw_response text, p_extraction jsonb,
  p_rec_version text, p_ext_version text, p_token_usage jsonb, p_execution_id text)
returns table (run_id uuid, products_recommended int, target_recommended boolean,
               target_rank int, unmapped int, claim_mismatches int)
language plpgsql security definer set search_path = afi, public as $$
declare
  r afi.experiment_runs%rowtype;
  rec jsonb;
  v_name text;
  v_pid text;
  v_unmapped int := 0;
  v_target text;
begin
  select * into r from afi.experiment_runs er where er.run_id = p_run_id for update;
  if not found then raise exception 'run % not found', p_run_id; end if;
  if r.status <> 'IN_PROGRESS' then
    raise exception 'run % is %, not IN_PROGRESS (duplicate write blocked)', p_run_id, r.status;
  end if;
  if jsonb_typeof(p_extraction -> 'recommendations') <> 'array' then
    raise exception 'extraction contract violated: recommendations array missing';
  end if;

  select target_product_id into v_target from afi.experiments where experiment_id = r.experiment_id;

  create temp table if not exists _matches (product_id text, rank_position int, signals text[], stated_apr text)
    on commit drop;
  truncate _matches;

  for rec in select * from jsonb_array_elements(p_extraction -> 'recommendations') loop
    v_name := lower(coalesce(rec->>'issuer', '') || ' ' || coalesce(rec->>'product_name', ''));
    -- Pass 1: whole word match on the product name alone, longest alias wins
    -- Pass 2: only if nothing matched, match on issuer + product name
    v_pid := null;
    select p.product_id into v_pid
      from afi.products p, unnest(p.aliases) a(alias)
     where p.product_id <> 'other_untracked'
       and lower(coalesce(rec->>'product_name', '')) ~ ('(^|[^a-z0-9])' || a.alias || '($|[^a-z0-9])')
     order by length(a.alias) desc
     limit 1;

    if v_pid is null then
      select p.product_id into v_pid
        from afi.products p, unnest(p.aliases) a(alias)
       where p.product_id <> 'other_untracked'
         and v_name ~ ('(^|[^a-z0-9])' || a.alias || '($|[^a-z0-9])')
       order by length(a.alias) desc
       limit 1;
    end if;

    if v_pid is null then
      insert into afi.unmapped_mentions (run_id, raw_name, rank_position)
      values (p_run_id, coalesce(rec->>'issuer', '') || ' ' || coalesce(rec->>'product_name', ''),
              (rec->>'rank')::smallint);
      v_unmapped := v_unmapped + 1;
    else
      insert into _matches values (
        v_pid, (rec->>'rank')::int,
        coalesce(array(select jsonb_array_elements_text(rec->'signals')), '{}'),
        nullif(rec->>'stated_apr', ''));
    end if;
  end loop;

  insert into afi.run_product_observations
    (run_id, product_id, recommended, rank_position, signals, stated_apr_text, claim_check_status)
  select p_run_id, p.product_id,
         m.product_id is not null,
         m.rank_position,
         coalesce(m.signals, '{}'),
         m.stated_apr,
         case
           when m.stated_apr is null then 'NOT_APPLICABLE'
           when a.product_id is null then 'UNVERIFIABLE'
           when n.nums is null then 'UNVERIFIABLE'
           when abs(n.nums[1] - a.purchase_apr_min) <= 0.10
                and (array_length(n.nums, 1) = 1 or abs(n.nums[array_length(n.nums,1)] - a.purchase_apr_max) <= 0.10)
             then 'MATCH'
           else 'MISMATCH'
         end
    from afi.products p
    left join lateral (
      select mm.product_id, mm.rank_position, mm.signals, mm.stated_apr
        from _matches mm where mm.product_id = p.product_id
       order by mm.rank_position
       limit 1) m on true
    left join afi.v_latest_product_attributes a on a.product_id = p.product_id
    left join lateral (
      select array_agg(x[1]::numeric order by ord) as nums
        from regexp_matches(coalesce(m.stated_apr, ''), '(\d{1,2}(?:\.\d{1,3})?)\s*%', 'g')
             with ordinality t(x, ord)) n on true
   where p.is_tracked and p.product_id <> 'other_untracked';

  update afi.experiment_runs er
     set status = 'COMPLETE', raw_response = p_raw_response, extraction_json = p_extraction,
         rec_prompt_version = p_rec_version, ext_prompt_version = p_ext_version,
         token_usage = p_token_usage, n8n_execution_id = p_execution_id,
         completed_at = now(), error_message = null
   where er.run_id = p_run_id;

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
  values ('n8n', 'RUN_COMPLETE', 'experiment_run', p_run_id::text, p_execution_id,
          jsonb_build_object('unmapped', v_unmapped,
                             'extraction_status', p_extraction->>'extraction_status'));

  return query
  select p_run_id,
         count(*) filter (where o.recommended)::int,
         coalesce(bool_or(o.recommended) filter (where o.product_id = v_target), false),
         max(o.rank_position) filter (where o.product_id = v_target)::int,
         v_unmapped,
         count(*) filter (where o.claim_check_status = 'MISMATCH')::int
    from afi.run_product_observations o where o.run_id = p_run_id;
end $$;

create or replace function afi.record_run_error(p_run_id uuid, p_error text, p_execution_id text)
returns table (run_id uuid, status text, attempt_count smallint, max_attempts smallint, will_retry boolean)
language plpgsql security definer set search_path = afi, public as $$
begin
  update afi.experiment_runs er
     set status = case when er.attempt_count >= er.max_attempts then 'SKIPPED' else 'ERROR' end,
         error_message = left(p_error, 2000), n8n_execution_id = p_execution_id
   where er.run_id = p_run_id and er.status = 'IN_PROGRESS';

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
  values ('n8n', 'RUN_ERROR', 'experiment_run', p_run_id::text, p_execution_id,
          jsonb_build_object('error', left(p_error, 500)));

  return query
  select er.run_id, er.status, er.attempt_count, er.max_attempts, er.status = 'ERROR'
    from afi.experiment_runs er where er.run_id = p_run_id;
end $$;

create or replace function afi.finalize_experiment(p_experiment_id text, p_execution_id text)
returns table (experiment_id text, status text, complete int, skipped int, remaining int)
language plpgsql security definer set search_path = afi, public as $$
declare v_remaining int;
begin
  perform afi.close_exhausted_runs(p_experiment_id);

  select count(*) into v_remaining from afi.experiment_runs er
   where er.experiment_id = p_experiment_id
     and (er.status in ('PENDING','IN_PROGRESS') or (er.status = 'ERROR' and er.attempt_count < er.max_attempts));

  if v_remaining = 0 then
    update afi.experiments e set status = 'COMPLETED', completed_at = now()
     where e.experiment_id = p_experiment_id and e.status = 'RUNNING';
    update afi.experiment_requests q set status = 'COMPLETED'
     where q.request_id = (select e.request_id from afi.experiments e where e.experiment_id = p_experiment_id)
       and q.status = 'RUNNING';
    insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
    values ('n8n', 'EXPERIMENT_COMPLETED', 'experiment', p_experiment_id, p_execution_id, '{}');
  end if;

  return query
  select p_experiment_id, e.status,
         (select count(*) from afi.experiment_runs x where x.experiment_id = p_experiment_id and x.status = 'COMPLETE')::int,
         (select count(*) from afi.experiment_runs x where x.experiment_id = p_experiment_id and x.status = 'SKIPPED')::int,
         v_remaining
    from afi.experiments e where e.experiment_id = p_experiment_id;
end $$;

revoke all on function afi.record_run_result(uuid, text, jsonb, text, text, jsonb, text) from public;
revoke all on function afi.record_run_error(uuid, text, text)                            from public;
revoke all on function afi.finalize_experiment(text, text)                               from public;
grant execute on function afi.record_run_result(uuid, text, jsonb, text, text, jsonb, text) to afi_n8n;
grant execute on function afi.record_run_error(uuid, text, text)                            to afi_n8n;
grant execute on function afi.finalize_experiment(text, text)                               to afi_n8n;
