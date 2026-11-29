"use client";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { cn } from "@/lib/utils";

type RankRow = { date: string; HOLD: number | null; CUT_25: number | null; HIKE_25: number | null; n: number };
type BacktestRow = { model: string; horizon_q: number; mae: number; rmse: number; skill_vs_naive: number; n_origins: number };

function RankTable({ rows }: { rows: RankRow[] }) {
  const cols: DataColumn<RankRow>[] = [
    { accessorKey: "date", header: "FOMC date" },
    { accessorKey: "HOLD", header: "Hold", meta: { numeric: true }, cell: ({ row }) => (row.original.HOLD === null ? "n/a" : `${row.original.HOLD} of ${row.original.n}`) },
    { accessorKey: "CUT_25", header: "Cut 25", meta: { numeric: true }, cell: ({ row }) => (row.original.CUT_25 === null ? "n/a" : `${row.original.CUT_25} of ${row.original.n}`) },
    { accessorKey: "HIKE_25", header: "Hike 25", meta: { numeric: true }, cell: ({ row }) => (row.original.HIKE_25 === null ? "n/a" : `${row.original.HIKE_25} of ${row.original.n}`) },
  ];
  return <DataTable columns={cols} data={rows} csvFilename="rank-by-scenario.csv" maxHeight={300} />;
}

function BacktestTable({ rows, selected }: { rows: BacktestRow[]; selected: string }) {
  const cols: DataColumn<BacktestRow>[] = [
    {
      accessorKey: "model",
      header: "Model",
      cell: ({ row }) => <span className={cn("font-mono text-xs", row.original.model === selected && "font-semibold text-primary")}>{row.original.model}</span>,
    },
    { accessorKey: "horizon_q", header: "Horizon (q)", meta: { numeric: true } },
    { accessorKey: "mae", header: "MAE", meta: { numeric: true }, cell: ({ row }) => row.original.mae.toFixed(3) },
    { accessorKey: "rmse", header: "RMSE", meta: { numeric: true }, cell: ({ row }) => row.original.rmse.toFixed(3) },
    {
      accessorKey: "skill_vs_naive",
      header: "Skill vs naive",
      meta: { numeric: true },
      cell: ({ row }) => `${row.original.skill_vs_naive >= 0 ? "+" : ""}${row.original.skill_vs_naive.toFixed(3)}`,
    },
  ];
  return (
    <DataTable
      columns={cols}
      data={rows}
      csvFilename="forecast-backtest.csv"
      maxHeight={320}
      getRowClassName={(r) => (r.model === selected ? "bg-primary/10" : undefined)}
    />
  );
}

export const OutlookTables = { RankTable, BacktestTable };
