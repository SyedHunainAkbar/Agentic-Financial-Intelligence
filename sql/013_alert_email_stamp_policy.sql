-- 013 Allow the app to stamp emailed_at on OPEN alerts (defect found in AFI 92a).
-- p_app_ack only permits updates whose new row is ACKNOWLEDGED or RESOLVED, so
-- stamping emailed_at on an OPEN alert violated RLS. Permissive policies are OR'ed;
-- the column grant (012) still limits afi_app to updating emailed_at and status only.
drop policy if exists p_app_email_stamp on afi.pricing_alerts;
create policy p_app_email_stamp on afi.pricing_alerts
  for update to afi_app
  using (status = 'OPEN')
  with check (status = 'OPEN' and emailed_at is not null);
