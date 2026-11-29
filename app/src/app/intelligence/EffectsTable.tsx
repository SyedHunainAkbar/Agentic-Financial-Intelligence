"use client";
import { DataTable, type DataColumn } from "@/components/DataTable";

const LABEL: Record<string, string> = {
  f_simple: "Simplicity priority",
  f_fee: "No annual fee",
  f_rewards: "Rewards maximization",
  f_apr: "APR importance",
};

type Row = {
  term: string;
  ame_pp: number | null;
  lpm_pp: number | null;
  lpm_low: number | null;
  lpm_high: number | null;
  lpm_p: number | null;
};

export function EffectsTable({ data }: { data: Row[] }) {
  const cols: DataColumn<Row>[] = [
    { accessorKey: "term", header: "Priority", cell: ({ row }) => LABEL[row.original.term] ?? row.original.term },
    {
      accessorKey: "ame_pp",
      header: "AME pp",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.ame_pp === null ? "n/a" : `${row.original.ame_pp >= 0 ? "+" : ""}${row.original.ame_pp.toFixed(1)}`),
    },
    {
      id: "lpm",
      header: "Linear pp",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.lpm_pp === null ? "n/a" : `${row.original.lpm_pp >= 0 ? "+" : ""}${row.original.lpm_pp.toFixed(1)}`),
    },
    {
      id: "ci",
      header: "95% CI",
      meta: { numeric: true },
      cell: ({ row }) =>
        row.original.lpm_low === null || row.original.lpm_high === null
          ? "n/a"
          : `${row.original.lpm_low.toFixed(1)} to ${row.original.lpm_high.toFixed(1)}`,
    },
    {
      accessorKey: "lpm_p",
      header: "p",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.lpm_p === null ? "n/a" : row.original.lpm_p < 0.001 ? "<0.001" : row.original.lpm_p.toFixed(3)),
    },
  ];
  return <DataTable columns={cols} data={data} csvFilename="factor-effects-table.csv" maxHeight={300} />;
}

type FirthRow = {
  term: string;
  firth_logodds: number | null;
  firth_or: number | null;
  firth_or_low: number | null;
  firth_or_high: number | null;
  firth_p: number | null;
};

// Firth penalized logistic regression, restored for capone_quicksilver:
// log odds, odds ratio = exp(estimate), 95% CI on the OR scale, and p.
export function FirthTable({ data }: { data: FirthRow[] }) {
  const cols: DataColumn<FirthRow>[] = [
    { accessorKey: "term", header: "Priority", cell: ({ row }) => LABEL[row.original.term] ?? row.original.term },
    {
      accessorKey: "firth_logodds",
      header: "Log odds",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.firth_logodds === null ? "n/a" : `${row.original.firth_logodds >= 0 ? "+" : ""}${row.original.firth_logodds.toFixed(2)}`),
    },
    {
      accessorKey: "firth_or",
      header: "Odds ratio",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.firth_or === null ? "n/a" : row.original.firth_or.toFixed(2)),
    },
    {
      id: "or_ci",
      header: "95% CI (OR)",
      meta: { numeric: true },
      cell: ({ row }) =>
        row.original.firth_or_low === null || row.original.firth_or_high === null
          ? "n/a"
          : `${row.original.firth_or_low.toFixed(2)} to ${row.original.firth_or_high.toFixed(2)}`,
    },
    {
      accessorKey: "firth_p",
      header: "p",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.firth_p === null ? "n/a" : row.original.firth_p < 0.001 ? "<0.001" : row.original.firth_p.toFixed(3)),
    },
  ];
  return <DataTable columns={cols} data={data} csvFilename="firth-logistic.csv" maxHeight={300} />;
}
