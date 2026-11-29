"use client";
import { DataTable, type DataColumn } from "@/components/DataTable";

export function FeedbackTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "prompt_version", header: "Prompt version", cell: ({ row }) => <span className="font-mono text-xs">{row.original.prompt_version}</span> },
    { accessorKey: "proposals", header: "Proposals", meta: { numeric: true } },
    { accessorKey: "reviewed", header: "Reviewed", meta: { numeric: true } },
    {
      accessorKey: "approval_rate",
      header: "Approval rate",
      meta: { numeric: true },
      cell: ({ row }) => (row.original.approval_rate === null ? "n/a" : `${Math.round(row.original.approval_rate * 100)}%`),
    },
    { accessorKey: "unsupported_claim", header: "Unsupported claim", meta: { numeric: true } },
    { accessorKey: "weak_evidence", header: "Weak evidence", meta: { numeric: true } },
    { accessorKey: "fidelity_failures", header: "Fidelity failures", meta: { numeric: true } },
  ];
  return <DataTable columns={cols} data={data} csvFilename="feedback-metrics.csv" maxHeight={300} />;
}
