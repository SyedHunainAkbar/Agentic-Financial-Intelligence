-- 011 Chat feedback: thumbs up/down on Evidence Chat answers, with the
-- numeric-fidelity flag the route computed. App role only; append-only use.
-- Idempotent.

create table if not exists afi.chat_feedback (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  target        text,
  question      text,
  mode          text,
  rating        smallint check (rating in (-1, 1)),
  numeric_check boolean
);

grant insert, select on afi.chat_feedback to afi_app;

alter table afi.chat_feedback enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'afi' and tablename = 'chat_feedback' and policyname = 'p_app_insert_feedback') then
    create policy p_app_insert_feedback on afi.chat_feedback for insert to afi_app with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'afi' and tablename = 'chat_feedback' and policyname = 'p_app_select_feedback') then
    create policy p_app_select_feedback on afi.chat_feedback for select to afi_app using (true);
  end if;
end $$;

-- Deny the Supabase anon/authenticated roles if present (defense in depth).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on afi.chat_feedback from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on afi.chat_feedback from authenticated;
  end if;
end $$;

-- Verification:
-- insert into afi.chat_feedback(target, question, mode, rating, numeric_check)
--   values ('capone_quicksilver', 'test', 'Grounded', 1, true);
-- select * from afi.chat_feedback order by id desc limit 5;
