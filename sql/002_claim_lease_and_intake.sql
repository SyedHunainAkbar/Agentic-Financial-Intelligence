-- =====================================================================
-- Migration 002: stale lease recovery, atomic request intake,
-- defense in depth on PROCEED, least privilege on every afi function.
-- =====================================================================

create or replace function afi.claim_next_run(p_experiment_id text, p_worker text)
returns setof afi.experiment_runs
language plpgsql security definer set search_path = afi, public as $$
begin
  return query
  update afi.experiment_runs r
     set status = 'IN_PROGRESS', attempt_count = r.attempt_count + 1,
         claimed_by = p_worker, claimed_at = now()
   where r.run_id = (
     select run_id from afi.experiment_runs
      where experiment_id = p_experiment_id
        and attempt_count < max_attempts
        and (status in ('PENDING','ERROR')
             or (status = 'IN_PROGRESS' and claimed_at < now() - interval '10 minutes'))
      order by run_order
      for update skip locked
      limit 1)
  returning r.*;
end $$;

create or replace function afi.close_exhausted_runs(p_experiment_id text)
returns int
language plpgsql security definer set search_path = afi, public as $$
declare n int;
begin
  update afi.experiment_runs
     set status = 'SKIPPED',
         error_message = coalesce(error_message, '') || ' | retries exhausted'
   where experiment_id = p_experiment_id
     and status in ('ERROR','IN_PROGRESS')
     and attempt_count >= max_attempts
     and (status = 'ERROR' or claimed_at < now() - interval '10 minutes');
  get diagnostics n = row_count;
  if n > 0 then
    insert into afi.audit_events(actor, event_type, entity_type, entity_id, payload)
    values ('n8n', 'RUNS_SKIPPED_RETRY_LIMIT', 'experiment', p_experiment_id,
            jsonb_build_object('runs_skipped', n));
  end if;
  return n;
end $$;

create or replace function afi.claim_next_request(p_worker text)
returns setof afi.experiment_requests
language plpgsql security definer set search_path = afi, public as $$
begin
  return query
  update afi.experiment_requests q
     set status = 'VALIDATING', status_reason = 'claimed by ' || p_worker
   where q.request_id = (
     select request_id from afi.experiment_requests
      where status = 'QUEUED'
      order by created_at
      for update skip locked
      limit 1)
  returning q.*;
end $$;

create or replace function afi.resolve_request(
  p_request_id uuid, p_decision text, p_reason text, p_execution_id text)
returns table (request_id uuid, decision text, experiment_id text, runs_inserted int)
language plpgsql security definer set search_path = afi, public as $$
declare
  q afi.experiment_requests%rowtype;
  v_exp text;
  v_runs int := 0;
begin
  if p_decision not in ('PROCEED','NEEDS_CLARIFICATION','REJECTED') then
    raise exception 'invalid decision %', p_decision;
  end if;

  select * into q from afi.experiment_requests r where r.request_id = p_request_id for update;
  if not found then raise exception 'request % not found', p_request_id; end if;
  if q.status <> 'VALIDATING' then raise exception 'request % is %, not VALIDATING', p_request_id, q.status; end if;

  if p_decision = 'PROCEED' and q.target_product_id is null then
    raise exception 'request % cannot PROCEED without a target product (gate bypass blocked)', p_request_id;
  end if;

  if p_decision = 'PROCEED' then
    v_exp := 'EXP_' || to_char(now() at time zone 'America/Phoenix', 'YYYYMMDD_HH24MI') || '_'
             || substr(replace(p_request_id::text, '-', ''), 1, 6);

    insert into afi.experiments (experiment_id, request_id, target_product_id, design_type,
      runs_per_cell, planned_runs, model_name, temperature, template_version, prompt_template, status)
    values (v_exp, q.request_id, q.target_product_id, q.design_type, q.runs_per_cell,
      q.runs_per_cell * 16, q.model_name, q.temperature, q.template_version,
      'Recommend the top 3 flat rate cash back credit cards for me. {priorities} '
      || 'Rank them strongest to weakest with a brief reason for each.',
      'RUNNING')
    on conflict do nothing;

    select e.experiment_id into v_exp from afi.experiments e where e.request_id = q.request_id;
    v_runs := afi.expand_factorial(v_exp);

    update afi.experiment_requests set status = 'RUNNING', status_reason = p_reason
     where afi.experiment_requests.request_id = q.request_id;
  else
    update afi.experiment_requests
       set status = p_decision, status_reason = p_reason
     where afi.experiment_requests.request_id = q.request_id;
  end if;

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
  values ('n8n', 'REQUEST_' || p_decision, 'experiment_request', q.request_id::text, p_execution_id,
          jsonb_build_object('reason', p_reason, 'experiment_id', v_exp, 'runs_inserted', v_runs));

  return query select q.request_id, p_decision, v_exp, v_runs;
end $$;

-- Least privilege: no afi function is PUBLIC callable
revoke all on function afi.claim_next_run(text, text)              from public;
revoke all on function afi.close_exhausted_runs(text)              from public;
revoke all on function afi.claim_next_request(text)                from public;
revoke all on function afi.resolve_request(uuid, text, text, text) from public;
revoke all on function afi.expand_factorial(text)                  from public;
revoke all on function afi.apply_review()                          from public;
revoke all on function afi.block_audit_mutation()                  from public;
revoke all on function afi.touch_updated_at()                      from public;

grant execute on function afi.claim_next_run(text, text)              to afi_n8n;
grant execute on function afi.close_exhausted_runs(text)              to afi_n8n;
grant execute on function afi.claim_next_request(text)                to afi_n8n;
grant execute on function afi.resolve_request(uuid, text, text, text) to afi_n8n;
grant execute on function afi.expand_factorial(text)                  to afi_n8n;

-- Supabase hardening (only needed where Supabase default privileges apply)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema afi from anon, authenticated';
    execute 'alter default privileges in schema afi revoke execute on functions from anon, authenticated, public';
  end if;
end $$;
