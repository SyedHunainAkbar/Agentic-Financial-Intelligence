"use client";
import { useMemo, useState } from "react";
import { post } from "@/lib/client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const inputCls =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

export function AlertActions({ id, status }: { id: number; status: string }) {
  const [s, setS] = useState(status);
  if (s !== "OPEN") return <Badge variant="secondary">{s}</Badge>;
  return (
    <Button
      variant="outline"
      size="xs"
      onClick={async () => {
        const r = await post("/api/alerts", { alert_id: id, status: "ACKNOWLEDGED" });
        if (r.ok) setS("ACKNOWLEDGED");
        else alert(r.data.error);
      }}
    >
      Acknowledge
    </Button>
  );
}

export function RateForm({ products }: { products: { product_id: string; issuer: string; product_name: string }[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    product_id: products.find((p) => p.product_id === "citi_double_cash")?.product_id ?? products[0]?.product_id ?? "",
    observation_date: today,
    apr_min: "",
    apr_max: "",
    source_url: "",
  });
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function record() {
    const r = await post("/api/rates", f);
    setMsg(r.ok ? { t: "Recorded and audited. Run the monitor to recompute today's position." } : { t: r.data.error ?? "Failed", err: true });
  }
  async function runMonitor() {
    const r = await post("/api/jobs", { job_type: "PRICING_MONITOR" });
    setMsg(r.ok ? { t: "Monitor job queued. AFI 04 runs within a minute; refresh to see the new snapshot." } : { t: r.data.error ?? "Failed", err: true });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Product">
          <Select value={f.product_id} onValueChange={(v) => setF({ ...f, product_id: v })}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a product" />
            </SelectTrigger>
            <SelectContent>
              {products.map((p) => (
                <SelectItem key={p.product_id} value={p.product_id}>
                  {p.issuer} {p.product_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Observed on">
          <input className={inputCls} type="date" max={today} value={f.observation_date} onChange={set("observation_date")} />
        </Field>
        <Field label="Minimum purchase APR (%)">
          <input className={inputCls} inputMode="decimal" placeholder="17.99" value={f.apr_min} onChange={set("apr_min")} />
        </Field>
        <Field label="Maximum purchase APR (%)">
          <input className={inputCls} inputMode="decimal" placeholder="27.99" value={f.apr_max} onChange={set("apr_max")} />
        </Field>
      </div>
      <Field label="Source URL (required)">
        <input className={inputCls} placeholder="https://issuer.com/card-page" value={f.source_url} onChange={set("source_url")} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button onClick={record}>Record verified rate</Button>
        <Button variant="outline" onClick={runMonitor}>
          Run monitor now (AFI 04)
        </Button>
      </div>
      {msg && (
        <div
          className={cn(
            "rounded-md border-l-2 px-3 py-2 text-sm",
            msg.err ? "border-l-destructive bg-destructive/10" : "border-l-primary bg-primary/10"
          )}
        >
          {msg.t}
        </div>
      )}
    </div>
  );
}

export function ScenarioLab({ current, peers }: { current: number; peers: { name: string; apr: number }[] }) {
  const [apr, setApr] = useState(current);
  const [accounts, setAccounts] = useState(1_000_000);
  const [revolve, setRevolve] = useState(45);
  const [balance, setBalance] = useState(5500);
  const [lift, setLift] = useState(1.5);

  const model = useMemo(() => {
    const rev = (a: number, rate: number) => a * (revolve / 100) * balance * (rate / 100);
    const calc = (rate: number) => {
      const steps = (current - rate) / 0.25;
      const newAcc = accounts * (lift / 100) * steps;
      const existingDelta = rev(accounts, rate) - rev(accounts, current);
      const newRev = rev(newAcc, rate);
      return { steps, newAcc, existingDelta, newRev, net: existingDelta + newRev };
    };
    const curve = Array.from({ length: 41 }, (_, i) => {
      const r = current - 2 + i * 0.1;
      return { r: Number(r.toFixed(2)), net: calc(r).net / 1e6 };
    });
    const best = curve.reduce((a, b) => (b.net > a.net ? b : a));
    return { ...calc(apr), curve, best };
  }, [apr, accounts, revolve, balance, lift, current]);

  const sorted = [...peers.map((p) => p.apr)].sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const rank = 1 + peers.filter((p) => p.apr < apr).length;
  const fmt = (v: number) => (v < 0 ? "−" : "+") + "$" + Math.abs(v / 1e6).toFixed(1) + "M";

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-1.5 rounded-md border-l-2 border-l-warning bg-warning/10 px-3 py-2 text-xs">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
          <span>
            <b>Illustrative, not an estimate.</b> Revenue effects depend on assumptions you set below. Public data cannot reveal the issuer's true elasticity; the
            pricing decision stays HUMAN_ONLY.
          </span>
        </div>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">
          Candidate minimum APR: <b className="text-foreground tabnum">{apr.toFixed(2)}%</b> (today {current.toFixed(2)}%)
          <input
            type="range"
            className="w-full accent-[var(--color-primary)]"
            min={current - 2}
            max={current + 2}
            step={0.05}
            value={apr}
            onChange={(e) => setApr(Number(e.target.value))}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Existing accounts">
            <input className={inputCls} type="number" value={accounts} onChange={(e) => setAccounts(Number(e.target.value))} />
          </Field>
          <Field label="Accounts revolving (%)">
            <input className={inputCls} type="number" value={revolve} onChange={(e) => setRevolve(Number(e.target.value))} />
          </Field>
          <Field label="Avg revolving balance ($)">
            <input className={inputCls} type="number" value={balance} onChange={(e) => setBalance(Number(e.target.value))} />
          </Field>
          <Field label="Account change per 25 bps (%)">
            <input className={inputCls} type="number" step={0.1} value={lift} onChange={(e) => setLift(Number(e.target.value))} />
          </Field>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Peer position</div>
            <div className="mt-1 font-mono text-lg font-semibold tabnum">
              Rank {rank} of {peers.length + 1}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {Math.round((apr - median) * 100)} bps vs peer median {median.toFixed(2)}%
            </div>
          </div>
          <div className="rounded-md border p-3">
            <div className="text-xs text-muted-foreground">Net annual interest revenue</div>
            <div className={cn("mt-1 font-mono text-lg font-semibold tabnum", model.net >= 0 ? "text-good" : "text-destructive")}>{fmt(model.net)}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              existing {fmt(model.existingDelta)} · new {fmt(model.newRev)}
            </div>
          </div>
        </div>
        <div className="rounded-md border p-3">
          <div className="mb-1 text-xs text-muted-foreground">Net revenue vs candidate APR under these assumptions</div>
          <ResponsiveContainer width="100%" height={150}>
            <AreaChart data={model.curve} margin={{ top: 6, right: 8, bottom: 2, left: -12 }}>
              <defs>
                <linearGradient id="netrev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-target)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--color-chart-target)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-chart-grid)" />
              <XAxis dataKey="r" tick={{ fontSize: 10, fill: "var(--color-muted-foreground)" }} tickFormatter={(v) => `${v}%`} minTickGap={30} />
              <YAxis tick={{ fontSize: 10, fill: "var(--color-muted-foreground)" }} tickFormatter={(v) => `$${v.toFixed(0)}M`} />
              <RTooltip
                contentStyle={{
                  background: "var(--color-popover)",
                  border: "1px solid var(--color-border)",
                  borderRadius: 6,
                  fontSize: 12,
                  color: "var(--color-popover-foreground)",
                }}
                formatter={(v: any) => [`$${Number(v).toFixed(1)}M`, "Net revenue"]}
                labelFormatter={(l) => `APR ${l}%`}
              />
              <ReferenceLine x={current} stroke="var(--color-muted-foreground)" strokeDasharray="3 3" label={{ value: "today", fontSize: 10, fill: "var(--color-muted-foreground)" }} />
              <ReferenceLine y={0} stroke="var(--color-muted-foreground)" />
              <Area type="monotone" dataKey="net" stroke="var(--color-chart-target)" strokeWidth={2} fill="url(#netrev)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
          <div className="mt-1 text-xs text-muted-foreground">
            Peak under these assumptions: <b className="text-foreground">{model.best.r.toFixed(2)}%</b>. Change an assumption and the peak moves, which is why
            this informs, rather than makes, the decision.
          </div>
        </div>
      </div>
    </div>
  );
}
