-- =====================================================================
-- Migration 003: feedback capture and organizational decision memory
-- Capture -> Aggregate -> Retrieve -> Improve -> Retest.
-- Workflow roles can read feedback and prompts but cannot modify prompts.
-- =====================================================================

alter table afi.action_reviews add column if not exists reason_code text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'action_reviews_reason_code_values') then
    alter table afi.action_reviews add constraint action_reviews_reason_code_values
      check (reason_code is null or reason_code in
        ('WEAK_EVIDENCE','UNSUPPORTED_CLAIM','NOT_ACTIONABLE','OUT_OF_SCOPE',
         'POLICY_CONCERN','NEEDS_MORE_DATA','OTHER'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'action_reviews_reason_required') then
    alter table afi.action_reviews add constraint action_reviews_reason_required
      check (decision = 'APPROVE' or reason_code is not null) not valid;
  end if;
end $$;

create table if not exists afi.prompt_versions (
  prompt_name     text not null check (prompt_name in
                    ('recommendation_agent','visibility_extractor','strategic_action_agent')),
  version         text not null,
  prompt_text     text not null,
  status          text not null default 'DRAFT' check (status in ('DRAFT','ACTIVE','RETIRED')),
  change_reason   text,
  approved_by     text,
  approved_at     timestamptz,
  created_at      timestamptz not null default now(),
  primary key (prompt_name, version),
  check (status <> 'ACTIVE' or (approved_by is not null and approved_at is not null))
);

create unique index if not exists ux_prompt_one_active
  on afi.prompt_versions (prompt_name) where status = 'ACTIVE';

alter table afi.prompt_versions enable row level security;
drop policy if exists p_read on afi.prompt_versions;
create policy p_read on afi.prompt_versions for select
  to afi_n8n, afi_mcp_readonly, afi_app using (true);

revoke all on afi.prompt_versions from public, afi_n8n, afi_mcp_readonly, afi_app;
grant select on afi.prompt_versions to afi_n8n, afi_mcp_readonly, afi_app;

create or replace function afi.audit_prompt_change() returns trigger
language plpgsql security definer set search_path = afi, public as $$
begin
  insert into afi.audit_events(actor, event_type, entity_type, entity_id, payload)
  values (coalesce(new.approved_by, current_user), 'PROMPT_' || new.status, 'prompt_version',
          new.prompt_name || ':' || new.version,
          jsonb_build_object('change_reason', new.change_reason));
  return new;
end $$;

drop trigger if exists trg_prompt_audit on afi.prompt_versions;
create trigger trg_prompt_audit after insert or update of status on afi.prompt_versions
  for each row execute function afi.audit_prompt_change();

revoke all on function afi.audit_prompt_change() from public;

create or replace view afi.v_feedback_metrics as
with latest_review as (
  select distinct on (action_id) action_id, decision, reason_code
  from afi.action_reviews
  order by action_id, created_at desc
)
select coalesce(a.prompt_version, 'unversioned')                         as prompt_version,
       count(*)                                                          as proposals,
       count(r.action_id)                                                as reviewed,
       count(*) filter (where r.decision = 'APPROVE')                    as approved,
       round(count(*) filter (where r.decision = 'APPROVE')::numeric
             / nullif(count(r.action_id), 0), 3)                         as approval_rate,
       count(*) filter (where r.reason_code = 'WEAK_EVIDENCE')           as weak_evidence,
       count(*) filter (where r.reason_code = 'UNSUPPORTED_CLAIM')       as unsupported_claim,
       count(*) filter (where r.reason_code = 'NOT_ACTIONABLE')          as not_actionable,
       count(*) filter (where r.reason_code = 'OUT_OF_SCOPE')            as out_of_scope,
       count(*) filter (where r.reason_code = 'POLICY_CONCERN')          as policy_concern,
       count(*) filter (where r.reason_code = 'NEEDS_MORE_DATA')         as needs_more_data,
       count(*) filter (where a.fidelity_passed is false)                as fidelity_failures
from afi.proposed_actions a
left join latest_review r on r.action_id = a.action_id
group by 1;

create or replace view afi.v_review_history as
select r.created_at          as reviewed_at,
       e.target_product_id,
       a.experiment_id,
       a.evidence_strength,
       a.recommended_action,
       r.decision,
       r.reason_code,
       r.comment             as reviewer_comment,
       a.prompt_version
from afi.action_reviews r
join afi.proposed_actions a on a.action_id = r.action_id
join afi.experiments e      on e.experiment_id = a.experiment_id;

create or replace view afi.v_unmapped_mentions_summary as
select lower(trim(raw_name))     as normalized_name,
       count(*)                  as mentions,
       count(distinct run_id)    as runs,
       min(created_at)           as first_seen,
       max(created_at)           as last_seen
from afi.unmapped_mentions
group by 1
order by mentions desc;

grant select on afi.v_feedback_metrics, afi.v_review_history, afi.v_unmapped_mentions_summary
  to afi_n8n, afi_mcp_readonly, afi_app;
