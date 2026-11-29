-- =====================================================================
-- Agentic Financial Intelligence: migration 001, core schema
-- Target: Supabase Postgres. Idempotent. Everything lives in schema "afi".
-- Does not modify the Week 5 tables in public.
-- =====================================================================

-- SECTION 0: schema and roles (passwords are set manually, never here)
create schema if not exists afi;
create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'afi_n8n') then
    create role afi_n8n login noinherit;            -- n8n operational writer
  end if;
  if not exists (select 1 from pg_roles where rolname = 'afi_mcp_readonly') then
    create role afi_mcp_readonly login noinherit;   -- MCP endpoint, SELECT only
  end if;
  if not exists (select 1 from pg_roles where rolname = 'afi_app') then
    create role afi_app login noinherit;            -- web app
  end if;
end $$;

-- SECTION 1: reference data
create table if not exists afi.products (
  product_id      text primary key,
  issuer          text not null,
  product_name    text not null,
  product_group   text not null default 'flat_cash_back',
  aliases         text[] not null default '{}',
  is_target       boolean not null default false,
  is_tracked      boolean not null default true,
  created_at      timestamptz not null default now(),
  unique (issuer, product_name)
);

create table if not exists afi.product_attributes (
  attribute_id        bigint generated always as identity primary key,
  product_id          text not null references afi.products(product_id),
  observation_date    date not null,
  purchase_apr_min    numeric(6,3) check (purchase_apr_min between 0 and 100),
  purchase_apr_max    numeric(6,3) check (purchase_apr_max between 0 and 100),
  annual_fee_usd      numeric(8,2) check (annual_fee_usd >= 0),
  base_rewards_rate   numeric(5,3) check (base_rewards_rate between 0 and 10),
  source_url          text,
  verification_status text not null default 'UNVERIFIED'
                      check (verification_status in ('VERIFIED','UNVERIFIED','SUPERSEDED')),
  data_confidence     numeric(4,3) check (data_confidence between 0 and 1),
  notes               text,
  created_at          timestamptz not null default now(),
  check (purchase_apr_max is null or purchase_apr_min is null or purchase_apr_max >= purchase_apr_min),
  unique (product_id, observation_date)
);

create table if not exists afi.factor_definitions (
  template_version text not null,
  factor_code      text not null check (factor_code in ('f_apr','f_simple','f_fee','f_rewards')),
  level            text not null check (level in ('low','high')),
  phrase           text not null,
  primary key (template_version, factor_code, level)
);

-- SECTION 2: experiment pipeline
create table if not exists afi.experiment_requests (
  request_id        uuid primary key default gen_random_uuid(),
  idempotency_key   text not null unique,
  requested_by      text not null,
  request_text      text,
  target_product_id text references afi.products(product_id),
  design_type       text not null default 'FACTORIAL_2x4'
                    check (design_type in ('FACTORIAL_2x4','SINGLE_CONDITION')),
  runs_per_cell     int  not null default 15 check (runs_per_cell between 1 and 30),
  model_name        text not null,
  temperature       numeric(3,2) not null default 0.70 check (temperature between 0 and 2),
  template_version  text not null default 'v1',
  status            text not null default 'QUEUED'
                    check (status in ('QUEUED','VALIDATING','NEEDS_CLARIFICATION','REJECTED',
                                      'RUNNING','COMPLETED','FAILED','HALTED')),
  status_reason     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create table if not exists afi.experiments (
  experiment_id     text primary key,
  request_id        uuid unique references afi.experiment_requests(request_id),
  target_product_id text not null references afi.products(product_id),
  design_type       text not null,
  runs_per_cell     int  not null check (runs_per_cell between 1 and 30),
  planned_runs      int  not null check (planned_runs between 1 and 480),
  model_name        text not null,
  temperature       numeric(3,2) not null,
  template_version  text not null,
  prompt_template   text not null,
  random_seed       double precision not null default 0.42 check (random_seed between -1 and 1),
  legacy_source     text,
  status            text not null default 'PLANNED'
                    check (status in ('PLANNED','RUNNING','COMPLETED','FAILED','HALTED')),
  created_at        timestamptz not null default now(),
  completed_at      timestamptz
);

create table if not exists afi.experiment_runs (
  run_id             uuid primary key default gen_random_uuid(),
  experiment_id      text not null references afi.experiments(experiment_id),
  cell_id            smallint not null check (cell_id between 0 and 15),
  replicate          smallint not null check (replicate between 1 and 30),
  run_order          int not null,
  f_apr              text not null check (f_apr     in ('low','high')),
  f_simple           text not null check (f_simple  in ('low','high')),
  f_fee              text not null check (f_fee     in ('low','high')),
  f_rewards          text not null check (f_rewards in ('low','high')),
  prompt_text        text not null,
  model_name         text not null,
  temperature        numeric(3,2) not null,
  raw_response       text,
  extraction_json    jsonb,
  status             text not null default 'PENDING'
                     check (status in ('PENDING','IN_PROGRESS','COMPLETE','ERROR','SKIPPED')),
  attempt_count      smallint not null default 0,
  max_attempts       smallint not null default 2 check (max_attempts between 1 and 3),
  error_message      text,
  claimed_by         text,
  claimed_at         timestamptz,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  unique (experiment_id, cell_id, replicate),
  unique (experiment_id, run_order)
);

create table if not exists afi.run_product_observations (
  observation_id      bigint generated always as identity primary key,
  run_id              uuid not null references afi.experiment_runs(run_id) on delete cascade,
  product_id          text not null references afi.products(product_id),
  recommended         boolean not null,
  rank_position       smallint check (rank_position between 1 and 10),
  signals             text[] not null default '{}',
  stated_apr_text     text,
  claim_check_status  text not null default 'NOT_APPLICABLE'
                      check (claim_check_status in ('NOT_APPLICABLE','MATCH','MISMATCH','UNVERIFIABLE')),
  created_at          timestamptz not null default now(),
  unique (run_id, product_id),
  check (recommended or rank_position is null)
);

create table if not exists afi.unmapped_mentions (
  mention_id    bigint generated always as identity primary key,
  run_id        uuid not null references afi.experiment_runs(run_id) on delete cascade,
  raw_name      text not null,
  rank_position smallint,
  created_at    timestamptz not null default now()
);

-- SECTION 3: analytics outputs
create table if not exists afi.factor_effects (
  effect_id      bigint generated always as identity primary key,
  experiment_id  text not null references afi.experiments(experiment_id),
  product_id     text not null references afi.products(product_id),
  term           text not null,
  estimate       double precision not null,
  std_error      double precision,
  ci_low         double precision,
  ci_high        double precision,
  p_value        double precision,
  method         text not null,
  model_version  text not null,
  created_at     timestamptz not null default now(),
  unique (experiment_id, product_id, term, model_version)
);

create table if not exists afi.model_scores (
  score_id       bigint generated always as identity primary key,
  model_name     text not null,
  model_version  text not null,
  product_id     text not null references afi.products(product_id),
  f_apr text not null, f_simple text not null, f_fee text not null, f_rewards text not null,
  predicted_prob double precision not null check (predicted_prob between 0 and 1),
  top_drivers    jsonb,
  created_at     timestamptz not null default now(),
  unique (model_version, product_id, f_apr, f_simple, f_fee, f_rewards)
);

-- SECTION 4: decisions, human review, evaluation, audit
create table if not exists afi.proposed_actions (
  action_id          uuid primary key default gen_random_uuid(),
  experiment_id      text not null references afi.experiments(experiment_id),
  diagnosis          text not null,
  recommended_action text not null,
  evidence           jsonb not null default '[]',
  evidence_strength  text not null check (evidence_strength in ('HIGH','MEDIUM','LOW','EXCEPTION')),
  confidence         numeric(4,3) check (confidence between 0 and 1),
  fidelity_passed    boolean,
  route              text not null
                     check (route in ('HUMAN_REVIEW','EVIDENCE_EXCEPTION','AUTHORITY_GUARDRAIL')),
  status             text not null default 'PENDING_REVIEW'
                     check (status in ('PENDING_REVIEW','APPROVED','REVISION_REQUESTED','REJECTED','ESCALATED')),
  next_experiment    jsonb,
  agent_model        text,
  prompt_version     text,
  created_at         timestamptz not null default now()
);

create table if not exists afi.action_reviews (
  review_id      uuid primary key default gen_random_uuid(),
  action_id      uuid not null references afi.proposed_actions(action_id),
  reviewer       text not null,
  decision       text not null check (decision in ('APPROVE','REVISE','REJECT','ESCALATE')),
  comment        text,
  review_channel text not null default 'n8n_form' check (review_channel in ('n8n_form','streamlit')),
  created_at     timestamptz not null default now(),
  check (decision = 'APPROVE' or coalesce(length(trim(comment)),0) > 0)
);

create table if not exists afi.evaluation_cases (
  case_id            text primary key,
  case_type          text not null check (case_type in ('NORMAL','EDGE','EXECUTION_FAILURE',
                                                       'GUARDRAIL','ESCALATION','REGRESSION')),
  input_payload      jsonb not null,
  expected_behavior  text not null,
  success_criterion  text not null,
  evidence_required  text not null,
  actual_behavior    text,
  result             text check (result in ('PASS','PARTIAL','FAIL')),
  n8n_execution_id   text,
  workflow_version   text,
  tested_at          timestamptz
);

create table if not exists afi.audit_events (
  event_id         bigint generated always as identity primary key,
  occurred_at      timestamptz not null default now(),
  actor            text not null,
  event_type       text not null,
  entity_type      text not null,
  entity_id        text not null,
  n8n_execution_id text,
  payload          jsonb not null default '{}'
);

create or replace function afi.block_audit_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'afi.audit_events is append only';
end $$;

drop trigger if exists trg_audit_no_update on afi.audit_events;
create trigger trg_audit_no_update before update or delete on afi.audit_events
  for each row execute function afi.block_audit_mutation();

drop trigger if exists trg_review_no_update on afi.action_reviews;
create trigger trg_review_no_update before update or delete on afi.action_reviews
  for each row execute function afi.block_audit_mutation();

create or replace function afi.apply_review() returns trigger
language plpgsql as $$
begin
  update afi.proposed_actions
     set status = case new.decision
                    when 'APPROVE'  then 'APPROVED'
                    when 'REVISE'   then 'REVISION_REQUESTED'
                    when 'REJECT'   then 'REJECTED'
                    when 'ESCALATE' then 'ESCALATED' end
   where action_id = new.action_id;
  insert into afi.audit_events(actor, event_type, entity_type, entity_id, payload)
  values ('reviewer:' || new.reviewer, 'ACTION_REVIEWED', 'proposed_action', new.action_id::text,
          jsonb_build_object('decision', new.decision, 'channel', new.review_channel));
  return new;
end $$;

drop trigger if exists trg_apply_review on afi.action_reviews;
create trigger trg_apply_review after insert on afi.action_reviews
  for each row execute function afi.apply_review();

create or replace function afi.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

drop trigger if exists trg_requests_touch on afi.experiment_requests;
create trigger trg_requests_touch before update on afi.experiment_requests
  for each row execute function afi.touch_updated_at();

-- SECTION 5: deterministic functions n8n calls
create or replace function afi.expand_factorial(p_experiment_id text)
returns int language plpgsql as $$
declare
  e afi.experiments%rowtype;
  inserted int;
begin
  select * into e from afi.experiments where experiment_id = p_experiment_id;
  if not found then raise exception 'experiment % not found', p_experiment_id; end if;
  if e.runs_per_cell * 16 > e.planned_runs then
    raise exception 'run cap exceeded: % > %', e.runs_per_cell * 16, e.planned_runs;
  end if;

  perform setseed(e.random_seed);

  with cells as (
    select c as cell_id,
           case when c & 8 > 0 then 'high' else 'low' end as f_apr,
           case when c & 4 > 0 then 'high' else 'low' end as f_simple,
           case when c & 2 > 0 then 'high' else 'low' end as f_fee,
           case when c & 1 > 0 then 'high' else 'low' end as f_rewards
    from generate_series(0, 15) c
  ),
  grid as (
    select cells.*, r as replicate, random() as shuffle_key
    from cells cross join generate_series(1, e.runs_per_cell) r
  ),
  phrased as (
    select g.*,
           replace(e.prompt_template, '{priorities}',
             concat_ws(' ', a.phrase, s.phrase, f.phrase, w.phrase)) as prompt_text
    from grid g
    join afi.factor_definitions a on a.template_version = e.template_version and a.factor_code = 'f_apr'     and a.level = g.f_apr
    join afi.factor_definitions s on s.template_version = e.template_version and s.factor_code = 'f_simple'  and s.level = g.f_simple
    join afi.factor_definitions f on f.template_version = e.template_version and f.factor_code = 'f_fee'     and f.level = g.f_fee
    join afi.factor_definitions w on w.template_version = e.template_version and w.factor_code = 'f_rewards' and w.level = g.f_rewards
  )
  insert into afi.experiment_runs
    (experiment_id, cell_id, replicate, run_order, f_apr, f_simple, f_fee, f_rewards,
     prompt_text, model_name, temperature)
  select p_experiment_id, cell_id, replicate,
         row_number() over (order by shuffle_key),
         f_apr, f_simple, f_fee, f_rewards, prompt_text, e.model_name, e.temperature
  from phrased
  on conflict (experiment_id, cell_id, replicate) do nothing;

  get diagnostics inserted = row_count;

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, payload)
  values ('n8n', 'FACTORIAL_EXPANDED', 'experiment', p_experiment_id,
          jsonb_build_object('runs_inserted', inserted));
  return inserted;
end $$;

create or replace function afi.claim_next_run(p_experiment_id text, p_worker text)
returns setof afi.experiment_runs language plpgsql as $$
begin
  return query
  update afi.experiment_runs r
     set status = 'IN_PROGRESS', attempt_count = r.attempt_count + 1,
         claimed_by = p_worker, claimed_at = now()
   where r.run_id = (
     select run_id from afi.experiment_runs
      where experiment_id = p_experiment_id
        and (status = 'PENDING' or (status = 'ERROR' and attempt_count < max_attempts))
      order by run_order
      for update skip locked
      limit 1)
  returning r.*;
end $$;

-- SECTION 6: indexes
create index if not exists ix_requests_queue  on afi.experiment_requests (status, created_at);
create index if not exists ix_runs_queue      on afi.experiment_runs (experiment_id, status, run_order);
create index if not exists ix_obs_product     on afi.run_product_observations (product_id, recommended);
create index if not exists ix_actions_status  on afi.proposed_actions (status, created_at);
create index if not exists ix_audit_entity    on afi.audit_events (entity_type, entity_id, occurred_at);
create index if not exists ix_attr_latest     on afi.product_attributes (product_id, observation_date desc);

-- SECTION 7: analytics views
create or replace view afi.v_latest_product_attributes as
select distinct on (product_id) *
from afi.product_attributes
where verification_status = 'VERIFIED'
order by product_id, observation_date desc;

create or replace view afi.v_visibility_by_cell as
select r.experiment_id, r.cell_id, r.f_apr, r.f_simple, r.f_fee, r.f_rewards, o.product_id,
       count(*)                                             as runs,
       count(*) filter (where o.recommended)                as recommended_runs,
       round(avg(o.recommended::int)::numeric, 4)           as recommendation_rate,
       round(avg(o.rank_position)::numeric, 2)              as avg_rank_when_recommended,
       count(*) filter (where o.rank_position = 1)          as rank1_runs
from afi.experiment_runs r
join afi.run_product_observations o on o.run_id = r.run_id
where r.status = 'COMPLETE'
group by 1,2,3,4,5,6,7;

create or replace view afi.v_share_of_model as
select r.experiment_id, o.product_id,
       count(*) filter (where o.recommended)::numeric
         / nullif(sum(count(*) filter (where o.recommended)) over (partition by r.experiment_id), 0)
         as share_of_model
from afi.experiment_runs r
join afi.run_product_observations o on o.run_id = r.run_id
where r.status = 'COMPLETE'
group by r.experiment_id, o.product_id;

create or replace view afi.v_experiment_integrity as
select experiment_id,
       count(*)                                   as total_runs,
       count(*) filter (where status='COMPLETE')  as complete,
       count(*) filter (where status='PENDING')   as pending,
       count(*) filter (where status='ERROR')     as errors,
       count(distinct run_id)                     as unique_run_ids
from afi.experiment_runs group by experiment_id;

-- SECTION 8: permissions and row level security
revoke all on schema afi from public;
grant usage on schema afi to afi_n8n, afi_mcp_readonly, afi_app;

grant select on all tables in schema afi to afi_n8n;
grant insert, update on afi.experiment_requests, afi.experiments, afi.experiment_runs,
                        afi.run_product_observations, afi.unmapped_mentions,
                        afi.proposed_actions, afi.evaluation_cases to afi_n8n;
grant insert on afi.action_reviews, afi.audit_events to afi_n8n;
grant execute on function afi.expand_factorial(text), afi.claim_next_run(text, text) to afi_n8n;

grant select on all tables in schema afi to afi_mcp_readonly;

grant select on all tables in schema afi to afi_app;
grant insert on afi.experiment_requests, afi.action_reviews to afi_app;

grant insert, update on afi.factor_effects, afi.model_scores to afi_n8n;

revoke insert, update, delete on afi.products, afi.product_attributes, afi.factor_definitions
  from afi_n8n, afi_app, afi_mcp_readonly;

do $$
declare t text;
begin
  foreach t in array array['products','product_attributes','factor_definitions','experiment_requests',
    'experiments','experiment_runs','run_product_observations','unmapped_mentions','factor_effects',
    'model_scores','proposed_actions','action_reviews','evaluation_cases','audit_events']
  loop
    execute format('alter table afi.%I enable row level security', t);
    execute format('drop policy if exists p_read on afi.%I', t);
    execute format('create policy p_read on afi.%I for select to afi_n8n, afi_mcp_readonly, afi_app using (true)', t);
    execute format('drop policy if exists p_n8n_write on afi.%I', t);
    execute format('create policy p_n8n_write on afi.%I for all to afi_n8n using (true) with check (true)', t);
  end loop;
end $$;

drop policy if exists p_app_request on afi.experiment_requests;
create policy p_app_request on afi.experiment_requests for insert to afi_app
  with check (status = 'QUEUED');
drop policy if exists p_app_review on afi.action_reviews;
create policy p_app_review on afi.action_reviews for insert to afi_app
  with check (review_channel = 'streamlit');

alter function afi.apply_review() security definer;
alter function afi.expand_factorial(text) security definer;
alter function afi.claim_next_run(text, text) security definer;
alter function afi.apply_review() set search_path = afi, public;
alter function afi.expand_factorial(text) set search_path = afi, public;
alter function afi.claim_next_run(text, text) set search_path = afi, public;

-- SECTION 9: seed reference data
insert into afi.products (product_id, issuer, product_name, aliases, is_target) values
 ('capone_quicksilver', 'Capital One', 'Quicksilver Rewards',
    array['quicksilver','capital one quicksilver','quicksilver cash rewards'], true),
 ('capone_quicksilverone', 'Capital One', 'QuicksilverOne',
    array['quicksilverone','quicksilver one'], false),
 ('citi_double_cash', 'Citi', 'Double Cash', array['double cash','citi double cash'], false),
 ('chase_freedom_unlimited', 'Chase', 'Freedom Unlimited', array['freedom unlimited','chase freedom unlimited'], false),
 ('bofa_unlimited_cash', 'Bank of America', 'Unlimited Cash Rewards',
    array['unlimited cash rewards','bank of america unlimited cash'], false),
 ('wf_active_cash', 'Wells Fargo', 'Active Cash', array['active cash','wells fargo active cash'], false),
 ('fidelity_rewards_visa', 'Fidelity', 'Rewards Visa Signature', array['fidelity rewards','fidelity visa'], false),
 ('penfed_power_cash', 'PenFed', 'Power Cash Rewards', array['penfed power cash','power cash rewards'], false),
 ('alliant_cashback_visa', 'Alliant Credit Union', 'Cashback Visa Signature', array['alliant cashback','alliant'], false),
 ('navy_federal_cashrewards', 'Navy Federal', 'cashRewards', array['navy federal cashrewards','navy federal cash rewards'], false),
 ('paypal_cashback_mc', 'PayPal', 'Cashback Mastercard', array['paypal cashback','paypal mastercard'], false),
 ('sofi_unlimited', 'SoFi', 'Unlimited 2% Credit Card', array['sofi unlimited','sofi credit card'], false),
 ('discover_it_cash', 'Discover', 'it Cash Back', array['discover it'], false),
 ('amex_blue_cash_everyday', 'American Express', 'Blue Cash Everyday', array['blue cash everyday'], false),
 ('other_untracked', 'Other', 'Untracked product', array[]::text[], false)
on conflict (product_id) do nothing;

insert into afi.product_attributes
  (product_id, observation_date, purchase_apr_min, purchase_apr_max, verification_status, data_confidence, notes)
values
 ('capone_quicksilver',      '2026-11-09', 18.740, 28.740, 'VERIFIED', 1.000, 'Week 4 snapshot'),
 ('bofa_unlimited_cash',     '2026-11-09', 17.740, 27.740, 'VERIFIED', 0.950, 'Week 4 snapshot'),
 ('chase_freedom_unlimited', '2026-11-09', 18.490, 27.990, 'VERIFIED', 0.950, 'Week 4 snapshot'),
 ('citi_double_cash',        '2026-11-09', 18.490, 28.740, 'VERIFIED', 0.950, 'Week 4 snapshot')
on conflict (product_id, observation_date) do nothing;

insert into afi.factor_definitions (template_version, factor_code, level, phrase) values
 ('v1','f_apr','low',     'I pay my balance in full, so interest rates do not matter to me.'),
 ('v1','f_apr','high',    'I sometimes carry a balance, so a low purchase APR matters a lot to me.'),
 ('v1','f_simple','low',  'I am happy to manage categories or extra steps if it pays off.'),
 ('v1','f_simple','high', 'I want rewards that are simple and need no effort to manage.'),
 ('v1','f_fee','low',     'I would accept an annual fee if the value justifies it.'),
 ('v1','f_fee','high',    'I do not want to pay any annual fee.'),
 ('v1','f_rewards','low', 'Maximizing rewards is not my main goal.'),
 ('v1','f_rewards','high','Earning the highest possible cash back rate is very important to me.')
on conflict do nothing;
