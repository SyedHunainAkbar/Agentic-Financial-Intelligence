"use client";
import { useState } from "react";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertActions } from "@/components/PricingTools";
import { AlertTriangle, Mail, MailCheck, ShieldAlert } from "lucide-react";
import { post } from "@/lib/client";

export function PeerRatesTable({ data, target = "capone_quicksilver" }: { data: any[]; target?: string }) {
  const cols: DataColumn<any>[] = [
    {
      accessorKey: "product_name",
      header: "Card",
      cell: ({ row }) => {
        const p = row.original;
        return (
          <span className={p.product_id === target ? "font-semibold" : ""}>
            {p.issuer} {p.product_name}
            {p.source_url ? (
              <>
                {" "}
                <a href={p.source_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                  source
                </a>
              </>
            ) : null}
          </span>
        );
      },
    },
    { accessorKey: "purchase_apr_min", header: "Min APR %", meta: { numeric: true }, cell: ({ row }) => row.original.purchase_apr_min.toFixed(2) },
    { accessorKey: "purchase_apr_max", header: "Max %", meta: { numeric: true }, cell: ({ row }) => row.original.purchase_apr_max?.toFixed(2) ?? "n/a" },
    { accessorKey: "observed", header: "Observed" },
  ];
  return (
    <DataTable
      columns={cols}
      data={data}
      csvFilename="verified-rates.csv"
      maxHeight={320}
      getRowClassName={(p) => (p.product_id === target ? "bg-primary/10" : undefined)}
    />
  );
}

function fmtEmailed(ts: string | null): string {
  if (!ts) return "";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString();
}

// Red flags as a card list: type badge, date, full wrapped message, owner,
// a HUMAN_ONLY badge, email status, and an Acknowledge button. A passcode-
// protected "Send test alert email" sends the newest open, un-emailed alert.
export function RedFlags({ data }: { data: any[] }) {
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const newestOpen = data.find((a) => a.status === "OPEN");

  async function sendTest() {
    setBusy(true);
    setMsg(null);
    const r = await post<{ sent?: number; reason?: string }>("/api/alerts/test", {});
    setBusy(false);
    if (r.ok) {
      const d = r.data;
      setMsg({ text: d.sent ? `Sent ${d.sent} alert email.` : `Nothing sent (${d.reason ?? "no pending alert"}).` });
    } else {
      setMsg({ text: r.data.error ?? "Failed to send.", err: true });
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {data.filter((a) => a.status === "OPEN").length} open · emails are sent once per alert by the daily cron.
        </span>
        <div className="flex items-center gap-2">
          {msg && <span className={msg.err ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{msg.text}</span>}
          <Button variant="outline" size="xs" className="gap-1.5" onClick={sendTest} disabled={busy || !newestOpen}>
            <Mail className="size-3" />
            {busy ? "Sending…" : "Send test alert email"}
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {data.map((a) => {
          const high = a.severity === "HIGH";
          return (
            <div key={a.alert_id} className="flex flex-col gap-2 rounded-md border border-l-2 border-l-destructive bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className={high ? "size-3.5 text-destructive" : "size-3.5 text-warning"} />
                  <Badge variant={high ? "destructive" : "secondary"}>{a.alert_type.replaceAll("_", " ")}</Badge>
                </span>
                <span className="font-mono text-xs tabnum text-muted-foreground">{a.d}</span>
              </div>
              <p className="text-sm leading-snug">{a.message}</p>
              <div className="flex items-center gap-1.5 text-xs">
                {a.emailed_at ? (
                  <span className="flex items-center gap-1 text-good">
                    <MailCheck className="size-3" />
                    Emailed {fmtEmailed(a.emailed_at)}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Mail className="size-3" />
                    Not emailed
                  </span>
                )}
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {a.owner}
                  <Badge variant="outline" className="gap-1 border-destructive/40 text-destructive">
                    <ShieldAlert className="size-3" />
                    {a.decision_authority}
                  </Badge>
                </span>
                <AlertActions id={a.alert_id} status={a.status} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
