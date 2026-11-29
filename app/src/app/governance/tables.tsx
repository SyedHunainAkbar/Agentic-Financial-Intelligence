"use client";
import { DataTable, type DataColumn } from "@/components/DataTable";
import { Badge } from "@/components/ui/badge";
import { Check, X } from "lucide-react";
import { formatTimestamp } from "@/lib/format";

const yesNo = (v: boolean) =>
  v ? (
    <Badge variant="destructive" className="gap-1">
      <Check className="size-3" />
      yes
    </Badge>
  ) : (
    <Badge className="gap-1 bg-good text-good-foreground">
      <X className="size-3" />
      no
    </Badge>
  );

export function RolesTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "rolname", header: "Role", cell: ({ row }) => <span className="font-mono text-xs">{row.original.rolname}</span> },
    { accessorKey: "can_edit_prompts", header: "Edit prompts", cell: ({ row }) => yesNo(row.original.can_edit_prompts) },
    { accessorKey: "can_write_rates", header: "Write rates", cell: ({ row }) => yesNo(row.original.can_write_rates) },
    { accessorKey: "can_delete_audit", header: "Delete audit", cell: ({ row }) => yesNo(row.original.can_delete_audit) },
    {
      accessorKey: "can_submit_requests",
      header: "Submit",
      cell: ({ row }) =>
        row.original.can_submit_requests ? (
          <Badge variant="outline" className="text-primary">
            yes
          </Badge>
        ) : (
          <Badge variant="secondary">no</Badge>
        ),
    },
  ];
  return <DataTable columns={cols} data={data} csvFilename="roles.csv" maxHeight={280} />;
}

export function TestsTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "id", header: "Case", cell: ({ row }) => <span className="font-mono text-xs">{row.original.id}</span> },
    { accessorKey: "type", header: "Type" },
    { accessorKey: "input", header: "Input" },
    { accessorKey: "expected", header: "Expected" },
    {
      accessorKey: "result",
      header: "Result",
      cell: ({ row }) =>
        row.original.result.startsWith("PASS") ? (
          <Badge className="bg-good text-good-foreground">{row.original.result}</Badge>
        ) : (
          <Badge variant="secondary">{row.original.result}</Badge>
        ),
    },
    { accessorKey: "evidence", header: "Evidence" },
  ];
  return <DataTable columns={cols} data={data} csvFilename="test-scorecard.csv" maxHeight={420} />;
}

export function PromptsTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "prompt_name", header: "Prompt", cell: ({ row }) => <span className="font-mono text-xs">{row.original.prompt_name}</span> },
    { accessorKey: "version", header: "Version", cell: ({ row }) => <span className="font-mono text-xs">{row.original.version}</span> },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) =>
        row.original.status === "ACTIVE" ? (
          <Badge variant="outline" className="text-primary">
            ACTIVE
          </Badge>
        ) : (
          <Badge variant="secondary">{row.original.status}</Badge>
        ),
    },
    { accessorKey: "approved_by", header: "Approved by", cell: ({ row }) => row.original.approved_by ?? "n/a" },
    { accessorKey: "change_reason", header: "Why" },
  ];
  return <DataTable columns={cols} data={data} csvFilename="prompt-registry.csv" maxHeight={320} />;
}

export function UnmappedTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "normalized_name", header: "Unmapped name" },
    { accessorKey: "mentions", header: "Mentions", meta: { numeric: true } },
    { accessorKey: "runs", header: "Runs", meta: { numeric: true } },
  ];
  return <DataTable columns={cols} data={data} csvFilename="unmapped-mentions.csv" maxHeight={320} />;
}

export function AuditTable({ data }: { data: any[] }) {
  const cols: DataColumn<any>[] = [
    { accessorKey: "event_id", header: "#", meta: { numeric: true }, cell: ({ row }) => <span className="font-mono text-xs">{row.original.event_id}</span> },
    { accessorKey: "occurred_at", header: "When", cell: ({ row }) => formatTimestamp(row.original.occurred_at) },
    { accessorKey: "actor", header: "Actor" },
    { accessorKey: "event_type", header: "Event", cell: ({ row }) => <Badge variant="secondary">{row.original.event_type}</Badge> },
    {
      id: "entity",
      header: "Entity",
      cell: ({ row }) => (
        <span className="font-mono text-xs">
          {row.original.entity_type}:{String(row.original.entity_id).slice(0, 18)}
        </span>
      ),
    },
    {
      accessorKey: "n8n_execution_id",
      header: "n8n execution",
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.n8n_execution_id ?? ""}</span>,
    },
  ];
  return <DataTable columns={cols} data={data} csvFilename="audit-trail.csv" maxHeight={480} />;
}
