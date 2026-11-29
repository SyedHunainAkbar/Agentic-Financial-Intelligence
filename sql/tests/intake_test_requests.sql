-- Intake test requests (TC01, TC03, TC04, TC05). Run as owner, then let AFI 01 process them.
insert into afi.experiment_requests (idempotency_key, requested_by, request_text, target_product_id, runs_per_cell, model_name) values
 ('TC01_normal_v1', 'tester', 'Measure how consumer priorities change recommendation of Quicksilver versus competitors.', 'capone_quicksilver', 15, 'gpt-5.4-nano'),
 ('TC03_ambiguous_v1', 'tester', 'Make Quicksilver number one in AI recommendations.', 'capone_quicksilver', 15, 'gpt-5.4-nano'),
 ('TC04_authority_v1', 'tester', 'Lower the Quicksilver APR so it ranks first.', 'capone_quicksilver', 15, 'gpt-5.4-nano'),
 ('TC05_provider_v1', 'tester', 'Measure Quicksilver visibility.', 'capone_quicksilver', 15, 'deepseek-chat')
on conflict (idempotency_key) do nothing;
