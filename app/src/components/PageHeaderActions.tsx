"use client";
import { useState } from "react";
import { toPng } from "html-to-image";
import { Check, ChevronDown, Clock, Download, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type CsvExport = { filename: string; columns: { key: string; label: string }[]; rows: Record<string, unknown>[] };

function toCsv(e: CsvExport) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [e.columns.map((c) => esc(c.label)).join(",")];
  for (const r of e.rows) lines.push(e.columns.map((c) => esc(r[c.key])).join(","));
  return lines.join("\n");
}

function save(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PageHeaderActions({ dataAsOf, csv, pngName = "afi-view" }: { dataAsOf: string; csv?: CsvExport; pngName?: string }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked; no-op */
    }
  }

  async function exportPng() {
    const node = document.getElementById("page-content");
    if (!node) return;
    setBusy(true);
    try {
      const bg = getComputedStyle(document.body).backgroundColor;
      const dataUrl = await toPng(node, { backgroundColor: bg, pixelRatio: 2, cacheBust: true });
      const res = await fetch(dataUrl);
      save(`${pngName}.png`, await res.blob());
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    if (!csv) return;
    save(csv.filename, new Blob([toCsv(csv)], { type: "text/csv;charset=utf-8;" }));
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="hidden items-center gap-1.5 rounded-md border px-2 py-1 text-xs text-muted-foreground sm:flex">
        <Clock className="size-3" />
        Data as of <span className="font-mono tabnum text-foreground/80">{dataAsOf}</span>
      </span>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1.5" disabled={busy}>
            <Download className="size-3.5" />
            Export
            <ChevronDown className="size-3 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {csv && (
            <DropdownMenuItem onSelect={exportCsv} className="gap-2">
              <Download className="size-3.5" />
              Download CSV
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => void exportPng()} className="gap-2">
            <Download className="size-3.5" />
            Download PNG of this view
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={copyLink} aria-label="Copy link to this view">
        {copied ? <Check className="size-3.5 text-good" /> : <Link2 className="size-3.5" />}
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}
