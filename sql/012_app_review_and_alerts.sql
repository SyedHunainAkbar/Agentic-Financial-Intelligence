-- 012 In-app human review + laptop-off pricing alerts.
--  * Let the web app submit reviews (review_channel = 'web_app').
--  * A view AFI 03 can poll for decided reviews.
--  * emailed_at on pricing_alerts so the alerts cron sends each flag once.
--  * run_all_pricing_monitors(actor): one call runs the monitor for every
--    verified product, dated in America/Phoenix (the issuer's operating tz).
--  * Schedule it daily via pg_cron when available.
-- Idempotent.

-- 1. Allow the web_app review channel (table check + RLS policy).
alter table afi.action_reviews drop constraint if exists action_reviews_review_channel_check;
alter table afi.action_reviews add constraint action_reviews_review_channel_check
  check (review_channel in ('n8n_form', 'streamlit', 'web_app'));

grant insert, select on afi.action_reviews to afi_app;

do $$
begin
  if exists (select 1 from pg_class where relname = 'action_reviews' and relnamespace = 'afi'::regnamespace and relrowsecurity) then
    drop policy if exists p_app_review on afi.action_reviews;
    create policy p_app_review on afi.action_reviews for insert to afi_app
      with check (review_channel in ('web_app', 'streamlit'));
  end if;
end $$;

-- 2. View for AFI 03 to poll decided reviews.
create or replace view afi.v_decided_reviews as
select distinct on (r.action_id)
       r.action_id, r.decision, r.reason_code, r.created_at as reviewed_at
  from afi.action_reviews r
 where r.decision in ('APPROVE', 'REVISE', 'REJECT', 'ESCALATE')
 order by r.action_id, r.created_at desc;

grant select on afi.v_decided_reviews to afi_app, afi_n8n, afi_mcp_readonly;

-- 3. emailed_at on pricing alerts; the app (alerts cron) sets it after sending.
alter table afi.pricing_alerts add column if not exists emailed_at timestamptz;
grant update (emailed_at) on afi.pricing_alerts to afi_app;

-- 4. Run the monitor for every verified product in one call.
create or replace function afi.run_all_pricing_monitors(p_actor text)
returns table (product_id text, snapshot_date date, route text)
language plpgsql security definer set search_path = afi, public as $$
declare
  r record;
  v_date date := (now() at time zone 'America/Phoenix')::date;
begin
  for r in select distinct a.product_id from afi.v_latest_product_attributes a loop
    begin
      return query
        select r.product_id, m.snapshot_date, m.route
          from afi.run_pricing_monitor(r.product_id, v_date, p_actor) m;
    exception when others then
      -- A product with too few peers raises inside the monitor; skip it.
      continue;
    end;
  end loop;
end $$;

revoke all on function afi.run_all_pricing_monitors(text) from public;
grant execute on function afi.run_all_pricing_monitors(text) to afi_app, afi_n8n;

-- 5. Schedule daily at 14:05 UTC via pg_cron if the extension is present.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron' and installed_version is not null)
     or exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('afi_daily_pricing_monitor', '5 14 * * *',
                          $cron$select afi.run_all_pricing_monitors('pg_cron')$cron$);
    raise notice 'Scheduled afi_daily_pricing_monitor via pg_cron (14:05 UTC).';
  else
    raise notice 'pg_cron not installed; schedule afi.run_all_pricing_monitors externally (e.g. Vercel cron calls /api/cron/alerts).';
  end if;
exception when others then
  raise notice 'pg_cron scheduling skipped: %', sqlerrm;
end $$;

-- Verification:
-- select * from afi.v_decided_reviews;
-- select * from afi.run_all_pricing_monitors('manual');
