-- 014 AI analyst usage ledger. One row per AI attempt so budgets can be
-- enforced across stateless serverless instances (in-memory counters do not
-- survive between invocations). App role only; append-only use.
--   * ip_hash: SHA-256 of client IP + CRON_SECRET (never the raw IP).
--   * tier: 'public' or 'passcode'.
--   * outcome: 'AI' (model answered), 'FALLBACK' (safeguard tripped, grounded
--     answer served) or 'BUDGET' (budget spent before any model call).
-- Idempotent.

create table if not exists afi.ai_usage (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  ip_hash       text not null,
  tier          text not null check (tier in ('public', 'passcode')),
  model         text,
  prompt_tokens integer,
  completion_tokens integer,
  total_tokens  integer,
  latency_ms    integer,
  outcome       text not null check (outcome in ('AI', 'FALLBACK', 'BUDGET')),
  target        text,
  mode          text
);

-- Budget checks count rows by ip_hash and by time window, so index both.
create index if not exists ai_usage_created_idx on afi.ai_usage (created_at desc);
create index if not exists ai_usage_ip_created_idx on afi.ai_usage (ip_hash, created_at desc);

grant insert, select on afi.ai_usage to afi_app;

alter table afi.ai_usage enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'afi' and tablename = 'ai_usage' and policyname = 'p_app_insert_ai_usage') then
    create policy p_app_insert_ai_usage on afi.ai_usage for insert to afi_app with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'afi' and tablename = 'ai_usage' and policyname = 'p_app_select_ai_usage') then
    create policy p_app_select_ai_usage on afi.ai_usage for select to afi_app using (true);
  end if;
end $$;

-- Deny the Supabase anon/authenticated roles if present (defense in depth).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on afi.ai_usage from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on afi.ai_usage from authenticated;
  end if;
end $$;

-- Verification:
-- insert into afi.ai_usage(ip_hash, tier, model, total_tokens, latency_ms, outcome)
--   values ('deadbeef', 'public', 'gpt-5.4-mini', 420, 1200, 'AI');
-- select outcome, count(*) from afi.ai_usage group by outcome;
