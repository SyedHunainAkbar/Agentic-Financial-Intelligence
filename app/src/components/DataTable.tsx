"use client";
import { useState } from "react";
import {
  type ColumnDef,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

// Column meta flag: numeric columns render mono + right-aligned + tabular-nums.
export type DataColumn<T> = ColumnDef<T> & { meta?: { numeric?: boolean } };

function toCsv<T>(columns: DataColumn<T>[], rows: T[]): string {
  const headers = columns.map((c) => String((c as any).header ?? (c as any).accessorKey ?? c.id ?? ""));
  const keys = columns.map((c) => (c as any).accessorKey ?? c.id);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(",")];
  for (const r of rows) {
    lines.push(keys.map((k) => esc(k ? (r as any)[k] : "")).join(","));
  }
  return lines.join("\n");
}

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function DataTable<T>({
  columns,
  data,
  csvFilename = "export.csv",
  maxHeight = 420,
  getRowClassName,
  caption,
}: {
  columns: DataColumn<T>[];
  data: T[];
  csvFilename?: string;
  maxHeight?: number;
  getRowClassName?: (row: T) => string | undefined;
  caption?: string;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : <span />}
        <Button
          variant="outline"
          size="xs"
          onClick={() => download(csvFilename, toCsv(columns, data))}
          aria-label="Download CSV"
        >
          <Download className="size-3" />
          CSV
        </Button>
      </div>
      <div className="overflow-auto rounded-md border" style={{ maxHeight }}>
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((header) => {
                  const numeric = (header.column.columnDef as DataColumn<T>).meta?.numeric;
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <TableHead
                      key={header.id}
                      className={cn(
                        "h-9 text-[11px] font-semibold uppercase tracking-wide",
                        numeric && "text-right"
                      )}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={cn(
                            "inline-flex items-center gap-1 hover:text-foreground",
                            numeric && "flex-row-reverse"
                          )}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ArrowUp className="size-3" />
                          ) : sorted === "desc" ? (
                            <ArrowDown className="size-3" />
                          ) : (
                            <ChevronsUpDown className="size-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className={cn("h-9", getRowClassName?.(row.original))}>
                  {row.getVisibleCells().map((cell) => {
                    const numeric = (cell.column.columnDef as DataColumn<T>).meta?.numeric;
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn("py-1.5", numeric && "text-right font-mono tabnum")}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-16 text-center text-sm text-muted-foreground">
                  No rows.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
