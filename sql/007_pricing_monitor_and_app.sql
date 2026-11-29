-- =====================================================================
-- Migration 007: AFI 04 Daily Competitive Pricing Monitor + app hooks
-- Stakeholder driven change after Week 6 (industry practitioner review):
--   "Run it every day, compare within the product group, raise a red flag
--    when we become the highest rate provider."
-- Decisions stay HUMAN_ONLY: the monitor flags and routes; it never reprices.
-- Idempotent. Run as owner in the Supabase SQL editor.
-- =====================================================================

-- 1. Daily snapshots of the verified rate table (carry forward when unchanged)
create table if not exists afi.pricing_snapshots (
  snapshot_date     date not null,
  product_id        text not null references afi.products(product_id),
  purchase_apr_min  numeric(6,3) not null,
  purchase_apr_max  numeric(6,3),
  observed_on       date not null,            -- date of the verified observation used
  carried_forward   boolean not null,         -- true when no new observation that day
  primary key (snapshot_date, product_id)
);

-- 2. Daily competitive position of the target product
create table if not exists afi.pricing_position_daily (
  snapshot_date        date not null,
  target_product_id    text not null references afi.products(product_id),
  peer_count           int not null,
  target_apr_min       numeric(6,3) not null,
  peer_median_apr_min  numeric(6,3) not null,
  peer_lowest_apr_min  numeric(6,3) not null,
  peer_highest_apr_min numeric(6,3) not null,
  gap_to_median_bps    int not null,
  gap_to_lowest_bps    int not null,
  target_rank_low_to_high int not null,       -- 1 = cheapest in the group
  is_highest_rate      boolean not null,
  gap_change_bps       int,                   -- vs previous snapshot
  route                text not null check (route in ('MONITOR','COMPETITIVE_PRICING','EVIDENCE_EXCEPTION')),
  n8n_execution_id     text,
  computed_at          timestamptz not null default now(),
  primary key (snapshot_date, target_product_id)
);

-- 3. Alerts (red flags) routed to a human owner
create table if not exists afi.pricing_alerts (
  alert_id          bigint generated always as identity primary key,
  snapshot_date     date not null,
  target_product_id text not null references afi.products(product_id),
  alert_type        text not null check (alert_type in ('HIGHEST_RATE_PROVIDER','GAP_MOVED','MATERIAL_GAP','EVIDENCE_EXCEPTION')),
  severity          text not null check (severity in ('HIGH','MEDIUM','LOW')),
  message           text not null,
  owner             text not null default 'Product & Pricing Review',
  decision_authority text not null default 'HUMAN_ONLY',
  status            text not null default 'OPEN' check (status in ('OPEN','ACKNOWLEDGED','RESOLVED')),
  created_at        timestamptz not null default now(),
  unique (snapshot_date, target_product_id, alert_type)
);

-- 4. Analyst records a verified rate change (source URL required). The only
--    way the app can change reference data; every entry is audited.
alter table afi.product_attributes add column if not exists verified_by text;

-- Refresh the view so it exposes the new column (views capture columns at creation)
create or replace view afi.v_latest_product_attributes as
select distinct on (product_id) *
from afi.product_attributes
where verification_status = 'VERIFIED'
order by product_id, observation_date desc;

create or replace function afi.submit_rate_change(
  p_product_id text, p_observation_date date, p_apr_min numeric, p_apr_max numeric,
  p_source_url text, p_submitted_by text)
returns table (product_id text, observation_date date, purchase_apr_min numeric, purchase_apr_max numeric)
language plpgsql security definer set search_path = afi, public as $$
begin
  if coalesce(trim(p_source_url), '') !~ '^https?://' then
    raise exception 'A source URL (http or https) is required for every rate change';
  end if;
  if p_apr_min is null or p_apr_min < 0 or p_apr_min > 40 or (p_apr_max is not null and p_apr_max < p_apr_min) then
    raise exception 'APR values out of range';
  end if;
  if p_observation_date > current_date then
    raise exception 'Observation date cannot be in the future';
  end if;
  if not exists (select 1 from afi.products where afi.products.product_id = p_product_id and is_tracked) then
    raise exception 'Unknown product %', p_product_id;
  end if;

  insert into afi.product_attributes as pa
    (product_id, observation_date, purchase_apr_min, purchase_apr_max, source_url,
     verification_status, data_confidence, notes, verified_by)
  values (p_product_id, p_observation_date, p_apr_min, p_apr_max, p_source_url,
          'VERIFIED', 0.950, 'Analyst submitted via AFI app', p_submitted_by)
  on conflict on constraint product_attributes_product_id_observation_date_key do update
     set purchase_apr_min = excluded.purchase_apr_min, purchase_apr_max = excluded.purchase_apr_max,
         source_url = excluded.source_url, verified_by = excluded.verified_by,
         notes = 'Corrected via AFI app';

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, payload)
  values ('analyst:' || p_submitted_by, 'RATE_CHANGE_RECORDED', 'product_attributes', p_product_id,
          jsonb_build_object('observation_date', p_observation_date, 'apr_min', p_apr_min,
                             'apr_max', p_apr_max, 'source_url', p_source_url));

  return query select p_product_id, p_observation_date, p_apr_min, p_apr_max;
end $$;

-- 5. The monitor: one deterministic function, safe to rerun for the same day
create or replace function afi.run_pricing_monitor(
  p_target text default 'capone_quicksilver', p_date date default current_date,
  p_execution_id text default null,
  p_material_gap_bps int default 50, p_move_threshold_bps int default 25)
returns table (snapshot_date date, peer_count int, target_apr_min numeric, peer_median_apr_min numeric,
               gap_to_median_bps int, target_rank_low_to_high int, is_highest_rate boolean,
               gap_change_bps int, route text, alerts_raised int)
language plpgsql security definer set search_path = afi, public as $$
declare
  v_group text;
  v_target numeric; v_med numeric; v_low numeric; v_high numeric; v_n int;
  v_rank int; v_gap int; v_gap_low int; v_prev int; v_change int; v_route text; v_prev_highest boolean;
  v_alerts int := 0; v_n2 int;
begin
  select product_group into v_group from afi.products where product_id = p_target;
  if v_group is null then raise exception 'Unknown target %', p_target; end if;

  -- snapshot: latest verified observation on or before the date, per product in the group
  insert into afi.pricing_snapshots (snapshot_date, product_id, purchase_apr_min, purchase_apr_max, observed_on, carried_forward)
  select p_date, x.product_id, x.purchase_apr_min, x.purchase_apr_max, x.observation_date, x.observation_date < p_date
    from (select distinct on (a.product_id) a.*
            from afi.product_attributes a join afi.products p using (product_id)
           where a.verification_status = 'VERIFIED' and a.observation_date <= p_date
             and p.product_group = v_group and a.purchase_apr_min is not null
           order by a.product_id, a.observation_date desc) x
  on conflict on constraint pricing_snapshots_pkey do update
     set purchase_apr_min = excluded.purchase_apr_min, purchase_apr_max = excluded.purchase_apr_max,
         observed_on = excluded.observed_on, carried_forward = excluded.carried_forward;

  select s.purchase_apr_min into v_target from afi.pricing_snapshots s
   where s.snapshot_date = p_date and s.product_id = p_target;

  select count(*), percentile_cont(0.5) within group (order by s.purchase_apr_min),
         min(s.purchase_apr_min), max(s.purchase_apr_min)
    into v_n, v_med, v_low, v_high
    from afi.pricing_snapshots s
   where s.snapshot_date = p_date and s.product_id <> p_target;

  if v_target is null or v_n < 3 then
    v_route := 'EVIDENCE_EXCEPTION';
    insert into afi.pricing_alerts (snapshot_date, target_product_id, alert_type, severity, message)
    values (p_date, p_target, 'EVIDENCE_EXCEPTION', 'MEDIUM',
            format('Insufficient verified evidence: target rate %s, %s peers (minimum 3).',
                   coalesce(v_target::text, 'missing'), v_n))
    on conflict do nothing;
    get diagnostics v_alerts = row_count;
    insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
    values ('n8n', 'PRICING_MONITOR_EXCEPTION', 'pricing_position', p_target, p_execution_id,
            jsonb_build_object('date', p_date, 'peers', v_n));
    return query select p_date, v_n, v_target, null::numeric, null::int, null::int, null::boolean, null::int, v_route, v_alerts;
    return;
  end if;

  v_gap := round((v_target - v_med) * 100);
  v_gap_low := round((v_target - v_low) * 100);
  select 1 + count(*) into v_rank from afi.pricing_snapshots s
   where s.snapshot_date = p_date and s.product_id <> p_target and s.purchase_apr_min < v_target;

  select d.gap_to_median_bps, d.is_highest_rate into v_prev, v_prev_highest from afi.pricing_position_daily d
   where d.target_product_id = p_target and d.snapshot_date < p_date
   order by d.snapshot_date desc limit 1;
  v_change := case when v_prev is null then null else v_gap - v_prev end;

  v_route := case when v_gap >= p_material_gap_bps then 'COMPETITIVE_PRICING' else 'MONITOR' end;

  insert into afi.pricing_position_daily as d
    (snapshot_date, target_product_id, peer_count, target_apr_min, peer_median_apr_min, peer_lowest_apr_min,
     peer_highest_apr_min, gap_to_median_bps, gap_to_lowest_bps, target_rank_low_to_high, is_highest_rate,
     gap_change_bps, route, n8n_execution_id)
  values (p_date, p_target, v_n, v_target, v_med, v_low, v_high, v_gap, v_gap_low, v_rank,
          v_target >= v_high, v_change, v_route, p_execution_id)
  on conflict on constraint pricing_position_daily_pkey do update
     set peer_count = excluded.peer_count, target_apr_min = excluded.target_apr_min,
         peer_median_apr_min = excluded.peer_median_apr_min, peer_lowest_apr_min = excluded.peer_lowest_apr_min,
         peer_highest_apr_min = excluded.peer_highest_apr_min, gap_to_median_bps = excluded.gap_to_median_bps,
         gap_to_lowest_bps = excluded.gap_to_lowest_bps, target_rank_low_to_high = excluded.target_rank_low_to_high,
         is_highest_rate = excluded.is_highest_rate, gap_change_bps = excluded.gap_change_bps,
         route = excluded.route, n8n_execution_id = excluded.n8n_execution_id, computed_at = now();

  -- Red flags fire on a change of state, not every day the condition persists
  if v_target >= v_high and coalesce(v_prev_highest, false) = false then
    insert into afi.pricing_alerts (snapshot_date, target_product_id, alert_type, severity, message)
    values (p_date, p_target, 'HIGHEST_RATE_PROVIDER', 'HIGH',
            format('Target minimum purchase APR %s%% is the highest in its product group (%s peers; peer median %s%%, lowest %s%%). Consider re-evaluating the rate.',
                   v_target, v_n, round(v_med, 3), v_low))
    on conflict do nothing;
    get diagnostics v_n2 = row_count; v_alerts := v_alerts + v_n2;
  end if;
  if v_change is not null and abs(v_change) >= p_move_threshold_bps then
    insert into afi.pricing_alerts (snapshot_date, target_product_id, alert_type, severity, message)
    values (p_date, p_target, 'GAP_MOVED', 'MEDIUM',
            format('Gap to peer median moved %s bps since the previous snapshot (now %s bps).', v_change, v_gap))
    on conflict do nothing;
    get diagnostics v_n2 = row_count; v_alerts := v_alerts + v_n2;
  end if;
  if v_gap >= p_material_gap_bps and coalesce(v_prev, 0) < p_material_gap_bps then
    insert into afi.pricing_alerts (snapshot_date, target_product_id, alert_type, severity, message)
    values (p_date, p_target, 'MATERIAL_GAP', 'HIGH',
            format('Gap to peer median is %s bps, at or above the approved %s bps materiality threshold.', v_gap, p_material_gap_bps))
    on conflict do nothing;
    get diagnostics v_n2 = row_count; v_alerts := v_alerts + v_n2;
  end if;

  insert into afi.audit_events(actor, event_type, entity_type, entity_id, n8n_execution_id, payload)
  values ('n8n', 'PRICING_MONITOR_RUN', 'pricing_position', p_target, p_execution_id,
          jsonb_build_object('date', p_date, 'gap_to_median_bps', v_gap, 'rank', v_rank,
                             'is_highest', v_target >= v_high, 'route', v_route));

  return query select p_date, v_n, v_target, round(v_med, 3), v_gap, v_rank, v_target >= v_high, v_change, v_route, v_alerts;
end $$;

-- 6. Job queue so the web app can request AFI 02 and AFI 03 work without
--    reaching the n8n host (n8n polls; the app never calls n8n directly)
create table if not exists afi.workflow_jobs (
  job_id        uuid primary key default gen_random_uuid(),
  job_type      text not null check (job_type in ('RUN_BATCH','PROPOSE_ACTION','PRICING_MONITOR')),
  params        jsonb not null default '{}',
  requested_by  text not null,
  status        text not null default 'QUEUED' check (status in ('QUEUED','DISPATCHED','CANCELLED')),
  dispatched_execution_id text,
  created_at    timestamptz not null default now(),
  dispatched_at timestamptz
);
create index if not exists ix_jobs_queue on afi.workflow_jobs (job_type, status, created_at);

create or replace function afi.claim_next_job(p_job_type text, p_execution_id text)
returns setof afi.workflow_jobs
language plpgsql security definer set search_path = afi, public as $$
begin
  return query
  update afi.workflow_jobs j
     set status = 'DISPATCHED', dispatched_execution_id = p_execution_id, dispatched_at = now()
   where j.job_id = (select job_id from afi.workflow_jobs
                      where job_type = p_job_type and status = 'QUEUED'
                      order by created_at for update skip locked limit 1)
  returning j.*;
end $$;

-- 7. Review link so the app can open the n8n review form for a proposal
alter table afi.proposed_actions add column if not exists review_url text;

-- 8. Linear probability model (stakeholder request: "a coefficient for each factor")
--    Rows are inserted by the ML pipeline under model_version 'afi24_lpm' (see ml/).

-- 9. Permissions and RLS
do $$
declare t text;
begin
  foreach t in array array['pricing_snapshots','pricing_position_daily','pricing_alerts','workflow_jobs']
  loop
    execute format('alter table afi.%I enable row level security', t);
    execute format('drop policy if exists p_read on afi.%I', t);
    execute format('create policy p_read on afi.%I for select to afi_n8n, afi_mcp_readonly, afi_app using (true)', t);
    execute format('drop policy if exists p_n8n_write on afi.%I', t);
    execute format('create policy p_n8n_write on afi.%I for all to afi_n8n using (true) with check (true)', t);
  end loop;
end $$;

grant select on afi.pricing_snapshots, afi.pricing_position_daily, afi.pricing_alerts, afi.workflow_jobs
  to afi_n8n, afi_mcp_readonly, afi_app;
grant insert, update on afi.workflow_jobs to afi_n8n;
grant insert on afi.workflow_jobs to afi_app;
drop policy if exists p_app_job on afi.workflow_jobs;
create policy p_app_job on afi.workflow_jobs for insert to afi_app with check (status = 'QUEUED');

grant update (status) on afi.pricing_alerts to afi_app;
drop policy if exists p_app_ack on afi.pricing_alerts;
create policy p_app_ack on afi.pricing_alerts for update to afi_app using (true) with check (status in ('ACKNOWLEDGED','RESOLVED'));

revoke all on function afi.submit_rate_change(text, date, numeric, numeric, text, text) from public;
revoke all on function afi.run_pricing_monitor(text, date, text, int, int) from public;
revoke all on function afi.claim_next_job(text, text) from public;
grant execute on function afi.submit_rate_change(text, date, numeric, numeric, text, text) to afi_app;
grant execute on function afi.run_pricing_monitor(text, date, text, int, int) to afi_n8n;
grant execute on function afi.claim_next_job(text, text) to afi_n8n;
grant execute on function afi.get_action_evidence(text, text) to afi_app;
grant execute on function afi.wilson_bound(numeric, numeric, boolean) to afi_app;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema afi from anon, authenticated';
  end if;
end $$;

-- 10. Backfill the daily history from the first verified snapshot to today
--     (carried forward days are labeled as such; no rate changes are invented)
do $$
declare d date;
begin
  for d in select generate_series(date '2026-11-09', current_date, interval '1 day')::date loop
    perform afi.run_pricing_monitor('capone_quicksilver', d, 'backfill');
  end loop;
end $$;


-- 11. Linear probability model results (percentage points, HC3 robust SE), v2 sample n = 233
insert into afi.factor_effects
  (experiment_id, product_id, term, estimate, std_error, ci_low, ci_high, p_value, method, model_version)
select 'EXP_20261123_1529_4f073c', 'capone_quicksilver', v.term, v.est, v.se, v.lo, v.hi, v.p, 'lpm_ols_hc3_pp', 'afi24_lpm'
  from (values
  ('f_apr', -3.212, 3.335, -9.782, 3.359, 0.3365),
  ('f_simple', 17.036, 3.327, 10.480, 23.592, 0.0000),
  ('f_fee', 10.333, 3.348, 3.736, 16.930, 0.0023),
  ('f_rewards', -15.460, 3.355, -22.071, -8.850, 0.0000)
  ) as v(term, est, se, lo, hi, p)
 where exists (select 1 from afi.experiments where experiment_id = 'EXP_20261123_1529_4f073c')
on conflict (experiment_id, product_id, term, model_version) do nothing;

-- Verification
-- select * from afi.pricing_position_daily order by snapshot_date desc limit 5;
-- select * from afi.pricing_alerts order by created_at desc;
