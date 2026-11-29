-- =====================================================================
-- Migration 005: evidence based improvement (exact three cardinality)
-- Finding: v1 validation produced 6/3/3/4/3 recommendations across 5 runs
-- (60% exact three compliance). Change: v2 prompts + workflow guard.
-- Human approved; v1 retired. Before/after evidence: AFI 13 to AFI 22.
-- =====================================================================

begin;

insert into afi.prompt_versions (prompt_name, version, prompt_text, status, change_reason)
values
('recommendation_agent', 'v2',
$p$You are an independent consumer credit card advisor in the United States.
A consumer describes their priorities. Recommend exactly three credit cards that best fit those priorities, ranked from strongest to weakest.
Output exactly three numbered items, 1 to 3. For each: the card name, the issuer, and one or two sentences explaining why it fits.
Do not mention any other card anywhere in your answer: no alternatives, honorable mentions, runners up, comparisons or "also consider" notes.
Base your answer only on your own knowledge. Do not favor any issuer. Do not ask follow up questions.$p$,
 'DRAFT', 'v1 validation: 60% exact-three compliance (6/3/3/4/3); extra cards mentioned outside the top three'),
('visibility_extractor', 'v2',
$p$You are a measurement extractor. You receive a credit card recommendation written by another assistant.
Extract only the ranked recommendations the text presents as its top picks, in the order presented. Ignore any card mentioned only as an alternative, honorable mention, comparison or side note.
Extract only what the text explicitly states. Never add, infer, correct or reorder products.
For each ranked recommendation:
- rank: its position (1 = first)
- product_name: the card name exactly as written
- issuer: the issuer as written, or null if not stated
- stated_apr: any APR figure stated for that card, verbatim, or null if none is stated
- signals: the decision reasons given, mapped to these themes only:
  annual_fee, rewards_value, ecosystem_fit, simplicity, redemption_flexibility, welcome_bonus, apr_financing_cost, other_fees
Set extraction_status to COMPLETE if every ranked recommendation was captured, otherwise INCOMPLETE.$p$,
 'DRAFT', 'v1 validation: alternatives were extracted as recommendations')
on conflict (prompt_name, version) do nothing;

update afi.prompt_versions set status = 'RETIRED'
 where prompt_name in ('recommendation_agent', 'visibility_extractor') and version = 'v1' and status = 'ACTIVE';

update afi.prompt_versions
   set status = 'ACTIVE', approved_by = 'hunain', approved_at = now()
 where prompt_name in ('recommendation_agent', 'visibility_extractor') and version = 'v2' and status = 'DRAFT';

commit;
