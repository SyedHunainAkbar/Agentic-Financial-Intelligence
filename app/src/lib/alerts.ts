import "server-only";
import { q } from "./db";

export type AlertRow = {
  alert_id: number;
  target_product_id: string;
  issuer: string;
  product_name: string;
  alert_type: string;
  severity: string;
  message: string;
  decision_authority: string;
  gap_to_median_bps: number | null;
  target_rank_low_to_high: number | null;
  peer_count: number | null;
  route: string | null;
  snapshot_date: string;
};

// OPEN alerts that have not been emailed yet, enriched with the day's position.
export async function getPendingAlertEmails(onlyNewest = false): Promise<AlertRow[]> {
  const rows = await q<any>(
    `select a.alert_id, a.target_product_id, p.issuer, p.product_name, a.alert_type, a.severity,
            a.message, a.decision_authority, to_char(a.snapshot_date,'YYYY-MM-DD') as snapshot_date,
            d.gap_to_median_bps, d.target_rank_low_to_high, d.peer_count, d.route
       from afi.pricing_alerts a
       join afi.products p on p.product_id = a.target_product_id
       left join afi.pricing_position_daily d
              on d.target_product_id = a.target_product_id and d.snapshot_date = a.snapshot_date
      where a.status = 'OPEN' and a.emailed_at is null
      order by a.created_at desc`
  );
  const mapped: AlertRow[] = rows.map((r: any) => ({
    alert_id: +r.alert_id,
    target_product_id: r.target_product_id,
    issuer: r.issuer,
    product_name: r.product_name,
    alert_type: r.alert_type,
    severity: r.severity,
    message: r.message,
    decision_authority: r.decision_authority,
    gap_to_median_bps: r.gap_to_median_bps === null ? null : +r.gap_to_median_bps,
    target_rank_low_to_high: r.target_rank_low_to_high === null ? null : +r.target_rank_low_to_high,
    peer_count: r.peer_count === null ? null : +r.peer_count,
    route: r.route,
    snapshot_date: r.snapshot_date,
  }));
  return onlyNewest ? mapped.slice(0, 1) : mapped;
}

function alertEmailHtml(a: AlertRow, appUrl: string): string {
  const gap = a.gap_to_median_bps === null ? "n/a" : `${a.gap_to_median_bps >= 0 ? "+" : ""}${a.gap_to_median_bps} bps`;
  const rank = a.target_rank_low_to_high !== null && a.peer_count !== null ? `${a.target_rank_low_to_high} of ${a.peer_count + 1}` : "n/a";
  const link = `${appUrl.replace(/\/$/, "")}/pricing?target=${encodeURIComponent(a.target_product_id)}`;
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:#71717a;font-size:13px">${k}</td><td style="padding:6px 0;text-align:right;font-family:ui-monospace,Menlo,monospace;font-size:13px;color:#18181b">${v}</td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;padding:24px;font-family:Inter,Arial,sans-serif">
  <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;border-collapse:separate">
    <tr><td style="padding:20px 24px;border-bottom:1px solid #e4e4e7">
      <div style="font-weight:700;font-size:15px;color:#0f766e">AFI Pricing Alert</div>
      <div style="font-size:13px;color:#71717a;margin-top:2px">${a.issuer} ${a.product_name}</div>
    </td></tr>
    <tr><td style="padding:20px 24px">
      <div style="display:inline-block;background:#fef2f2;color:#9f1239;border-radius:4px;padding:3px 8px;font-size:12px;font-weight:600">${a.alert_type.replaceAll("_", " ")}</div>
      <p style="font-size:14px;color:#18181b;line-height:1.5;margin:12px 0">${a.message}</p>
      <table role="presentation" width="100%" style="border-collapse:collapse;margin-top:8px">
        ${row("Product", `${a.issuer} ${a.product_name}`)}
        ${row("Alert type", a.alert_type.replaceAll("_", " "))}
        ${row("Gap to peer median", gap)}
        ${row("Rank (low to high)", rank)}
        ${row("Route", a.route ?? "n/a")}
        ${row("Decision authority", a.decision_authority)}
      </table>
      <div style="margin-top:20px"><a href="${link}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">Open pricing monitor</a></div>
      <p style="font-size:12px;color:#a1a1aa;margin-top:16px">Decision authority is HUMAN_ONLY. AFI never reprices; it flags and routes to a person.</p>
    </td></tr>
  </table></body></html>`;
}

// Send one email per pending alert via the Resend REST API, then stamp
// emailed_at so it is not sent again.
export async function sendAlertEmails(onlyNewest = false): Promise<{ sent: number; reason?: string; alert_ids?: number[] }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: 0, reason: "email not configured" };

  const to = process.env.ALERT_EMAIL_TO;
  if (!to) return { sent: 0, reason: "ALERT_EMAIL_TO not configured" };

  const appUrl = process.env.APP_PUBLIC_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://afi.example.com";
  const pending = await getPendingAlertEmails(onlyNewest);
  if (pending.length === 0) return { sent: 0, reason: "no pending alerts" };

  const sentIds: number[] = [];
  for (const a of pending) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: "AFI Alerts <onboarding@resend.dev>",
        to: [to],
        subject: `AFI pricing alert: ${a.issuer} ${a.product_name} — ${a.alert_type.replaceAll("_", " ")}`,
        html: alertEmailHtml(a, appUrl),
      }),
    });
    if (!res.ok) continue;
    await q(`update afi.pricing_alerts set emailed_at = now() where alert_id = $1`, [a.alert_id]);
    sentIds.push(a.alert_id);
  }
  return { sent: sentIds.length, alert_ids: sentIds };
}
