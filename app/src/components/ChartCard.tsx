"use client";
import { useState, type ReactNode } from "react";
import { BarChart3, Download, TableIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type ChartColumn = { key: string; label: string; numeric?: boolean };

function toCsv(columns: ChartColumn[], rows: Record<string, unknown>[]): string {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => esc(r[c.key])).join(","));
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

export function ChartCard({
  title,
  description,
  chart,
  columns,
  rows,
  csvFilename = "chart.csv",
  footer,
  className,
}: {
  title: string;
  description?: string;
  chart: ReactNode;
  columns: ChartColumn[];
  rows: Record<string, unknown>[];
  csvFilename?: string;
  footer?: ReactNode;
  className?: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <Card className={cn("gap-0", className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-sm font-semibold">{title}</CardTitle>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ToggleGroup
            type="single"
            size="sm"
            value={view}
            onValueChange={(v) => v && setView(v as "chart" | "table")}
            variant="outline"
          >
            <ToggleGroupItem value="chart" aria-label="Chart view" className="size-7 p-0">
              <BarChart3 className="size-3.5" />
            </ToggleGroupItem>
            <ToggleGroupItem value="table" aria-label="Table view" className="size-7 p-0">
              <TableIcon className="size-3.5" />
            </ToggleGroupItem>
          </ToggleGroup>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Download CSV"
            onClick={() => download(csvFilename, toCsv(columns, rows))}
          >
            <Download className="size-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-2">
        {view === "chart" ? (
          <div>{chart}</div>
        ) : (
          <div className="max-h-[360px] overflow-auto rounded-md border">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
                <TableRow>
                  {columns.map((c) => (
                    <TableHead
                      key={c.key}
                      className={cn("h-9 text-[11px] font-semibold uppercase tracking-wide", c.numeric && "text-right")}
                    >
                      {c.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i} className="h-9">
                    {columns.map((c) => (
                      <TableCell key={c.key} className={cn("py-1.5", c.numeric && "text-right font-mono tabnum")}>
                        {String(r[c.key] ?? "")}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {footer && <div className="mt-3 text-xs text-muted-foreground">{footer}</div>}
      </CardContent>
    </Card>
  );
}
