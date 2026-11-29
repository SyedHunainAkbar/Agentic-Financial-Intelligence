"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { KpiStrip, type Kpi } from "@/components/KpiStrip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Econ = {
  runs: number;
  retries: number;
  skipped: number;
  approvedDecisions: number;
  experimentsRun: number;
  byCall: { call: string; total: number; prompt: number; completion: number }[];
  totalTokens: number;
  totalPrompt: number;
  totalCompletion: number;
};

// Assumption defaults, overridable via the URL query string.
const DEFAULTS = {
  in_cost: 0.2, // USD per million input tokens
  out_cost: 1.25, // USD per million output tokens
  rate: 55, // analyst hourly rate
  minutes: 57, // analyst minutes saved per experiment (measured, AFI 53-54)
  per_month: 4, // experiments per month
};
type Assumptions = typeof DEFAULTS;

function readAssumptions(params: URLSearchParams): Assumptions {
  const n = (k: keyof Assumptions, ...aliases: string[]) => {
    for (const key of [k as string, ...aliases]) {
      const raw = params.get(key);
      const v = Number(raw);
      if (Number.isFinite(v) && raw !== null && raw !== "") return v;
    }
    return DEFAULTS[k];
  };
  // `out` is accepted as a short alias for out_cost so scenario deep links like
  // /economics?out=12.5 work.
  return { in_cost: n("in_cost"), out_cost: n("out_cost", "out"), rate: n("rate"), minutes: n("minutes"), per_month: n("per_month") };
}

const usd = (v: number, dp = 2) => `$${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const usd4 = (v: number) => `$${v.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;

function modelCost(prompt: number, completion: number, a: Pick<Assumptions, "in_cost" | "out_cost">) {
  return (prompt / 1_000_000) * a.in_cost + (completion / 1_000_000) * a.out_cost;
}

export function EconomicsPanel({ econ }: { econ: Econ }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const a = readAssumptions(new URLSearchParams(params.toString()));

  function setAssumption(key: keyof Assumptions, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === "" || Number(value) === DEFAULTS[key]) next.delete(key);
    else next.set(key, value);
    router.replace(next.toString() ? `${pathname}?${next}` : pathname, { scroll: false });
  }

  // "An experiment" is the primary experiment (AFI_PRIMARY_EXPERIMENT): all
  // 238 measured runs. Its cost is the whole measured token cost, not a
  // per-experiment average across every experiment ever run.
  const totalCost = modelCost(econ.totalPrompt, econ.totalCompletion, a);
  const costPerRun = econ.runs ? totalCost / econ.runs : 0;
  const runsPerExperiment = econ.runs; // 238, measured
  const costPerExperiment = totalCost;
  const costPer1000 = costPerRun * 1000;
  const costPerDecision = econ.approvedDecisions ? totalCost / econ.approvedDecisions : 0;
  const analystValuePerExperiment = (a.minutes / 60) * a.rate;
  const valueToCost = costPerExperiment ? analystValuePerExperiment / costPerExperiment : 0;
  const monthlyNet = (analystValuePerExperiment - costPerExperiment) * a.per_month;

  const kpis: Kpi[] = [
    { label: "Cost per run", value: usd4(costPerRun), context: `${econ.runs} runs measured`, tone: "default" },
    { label: "Cost per experiment", value: usd(costPerExperiment), context: `Runs per experiment: ${runsPerExperiment} (measured)`, tone: "default" },
    { label: "Cost per 1,000 runs", value: usd(costPer1000), context: "At the stated token prices", tone: "default" },
    { label: "Cost per approved decision", value: usd(costPerDecision, 2), context: `${econ.approvedDecisions} approved`, tone: "default" },
  ];
  const kpis2: Kpi[] = [
    { label: "Analyst value per experiment", value: usd(analystValuePerExperiment), context: `${a.minutes} min at ${usd(a.rate, 0)}/hr`, tone: "accent" },
    { label: "Value-to-cost ratio", value: `${valueToCost.toFixed(0)}×`, chip: { text: "analyst time dominates", tone: "good" }, context: "Analyst value ÷ model cost", tone: "accent" },
    { label: "Monthly net value", value: usd(monthlyNet, 0), context: `${a.per_month} experiments per month`, tone: "accent" },
    { label: "Total tokens measured", value: econ.totalTokens.toLocaleString(), context: `${Math.round(econ.totalTokens / econ.runs).toLocaleString()} per run`, tone: "default" },
  ];

  const fields: { key: keyof Assumptions; label: string; step: string; note?: string }[] = [
    { key: "in_cost", label: "USD per million input tokens", step: "0.01" },
    { key: "out_cost", label: "USD per million output tokens", step: "0.01" },
    { key: "rate", label: "Analyst hourly rate ($)", step: "1" },
    { key: "minutes", label: "Analyst minutes saved per experiment", step: "1", note: "Measured, AFI 53–54" },
    { key: "per_month", label: "Experiments per month", step: "1" },
  ];

  // Sensitivity: token price multiplier x analyst rate -> value-to-cost ratio.
  const tokenMults = [0.5, 1, 2, 10];
  const rates = [40, 55, 80];
  const sens = rates.map((r) => ({
    rate: r,
    cells: tokenMults.map((mult) => {
      // Cost of the one primary experiment at the scaled token price.
      const perExp = modelCost(econ.totalPrompt, econ.totalCompletion, { in_cost: a.in_cost * mult, out_cost: a.out_cost * mult });
      const value = (a.minutes / 60) * r;
      return perExp ? value / perExp : 0;
    }),
  }));

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip items={kpis} />
      <KpiStrip items={kpis2} />

      <div className="rounded-md border-l-2 border-l-primary bg-primary/10 px-3.5 py-2.5 text-sm">
        Model cost is negligible; value is driven by analyst time and decision quality.
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card className="flex flex-col gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Assumptions</CardTitle>
            <p className="text-xs text-muted-foreground">Editable inputs, stored in the URL so a view can be shared.</p>
          </CardHeader>
          <CardContent className="flex-1 space-y-3 pt-2">
            {fields.map((f) => (
              <label key={f.key} className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  {f.label}
                  <span className="rounded bg-muted px-1 py-0.5 text-[10px] uppercase tracking-wide">Assumption</span>
                  {f.note && <span className="text-[10px] font-normal text-primary">{f.note}</span>}
                </span>
                <input
                  type="number"
                  step={f.step}
                  defaultValue={a[f.key]}
                  onChange={(e) => setAssumption(f.key, e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm font-mono tabnum shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              </label>
            ))}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Measured token usage by call</CardTitle>
              <p className="text-xs text-muted-foreground">
                Summed from experiment_runs.token_usage across {econ.runs} completed runs. Retries {econ.retries}; skipped {econ.skipped}; approved actions {econ.approvedDecisions}.
              </p>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wide">Call</TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">Input</TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">Output</TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">Total</TableHead>
                      <TableHead className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">Modeled cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {econ.byCall.map((c) => (
                      <TableRow key={c.call} className="h-9">
                        <TableCell className="py-1.5 capitalize">{c.call}</TableCell>
                        <TableCell className="py-1.5 text-right font-mono tabnum">{c.prompt.toLocaleString()}</TableCell>
                        <TableCell className="py-1.5 text-right font-mono tabnum">{c.completion.toLocaleString()}</TableCell>
                        <TableCell className="py-1.5 text-right font-mono tabnum">{c.total.toLocaleString()}</TableCell>
                        <TableCell className="py-1.5 text-right font-mono tabnum">{usd4(modelCost(c.prompt, c.completion, a))}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="h-9 border-t font-medium">
                      <TableCell className="py-1.5">Total</TableCell>
                      <TableCell className="py-1.5 text-right font-mono tabnum">{econ.totalPrompt.toLocaleString()}</TableCell>
                      <TableCell className="py-1.5 text-right font-mono tabnum">{econ.totalCompletion.toLocaleString()}</TableCell>
                      <TableCell className="py-1.5 text-right font-mono tabnum">{econ.totalTokens.toLocaleString()}</TableCell>
                      <TableCell className="py-1.5 text-right font-mono tabnum">{usd4(totalCost)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card className="gap-0">
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Sensitivity: value-to-cost ratio</CardTitle>
              <p className="text-xs text-muted-foreground">Token price multiplier (columns) against analyst hourly rate (rows).</p>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wide">Analyst rate</TableHead>
                      {tokenMults.map((m) => (
                        <TableHead key={m} className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">
                          Token ×{m}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sens.map((row) => (
                      <TableRow key={row.rate} className="h-9">
                        <TableCell className="py-1.5 font-mono tabnum">{usd(row.rate, 0)}/hr</TableCell>
                        {row.cells.map((v, i) => (
                          <TableCell key={i} className={cn("py-1.5 text-right font-mono tabnum", v >= 100 ? "text-good" : v >= 10 ? "" : "text-warning")}>
                            {v >= 1000 ? `${Math.round(v / 1000)}k×` : `${Math.round(v)}×`}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Model calls run on a managed OpenAI endpoint at no incremental charge; costs are modeled at the stated list-price assumptions.
      </p>
    </div>
  );
}
