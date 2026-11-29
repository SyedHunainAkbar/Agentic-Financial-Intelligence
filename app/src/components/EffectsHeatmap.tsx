"use client";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { HeatRow } from "@/lib/queries";
import { cn } from "@/lib/utils";

const FACTORS: { key: string; label: string }[] = [
  { key: "f_simple", label: "Simplicity" },
  { key: "f_fee", label: "No annual fee" },
  { key: "f_rewards", label: "Rewards max." },
  { key: "f_apr", label: "APR importance" },
];

// Diverging shade: teal for positive pp, burgundy for negative, zinc near zero.
// Opacity scales with magnitude (cap ~50 pp).
function cellStyle(ame: number | null): React.CSSProperties {
  if (ame === null) return { background: "var(--color-muted)" };
  const mag = Math.min(1, Math.abs(ame) / 50);
  const color = ame >= 0 ? "var(--color-chart-target)" : "var(--color-chart-flag)";
  return { background: `color-mix(in oklab, ${color} ${Math.round(mag * 70) + 8}%, transparent)` };
}

export function EffectsHeatmap({ rows, target }: { rows: HeatRow[]; target: string }) {
  const router = useRouter();
  const ordered = [...rows].sort((a, b) => {
    if (a.product_id === target) return -1;
    if (b.product_id === target) return 1;
    return a.product_name.localeCompare(b.product_name);
  });

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader className="bg-muted/60">
          <TableRow>
            <TableHead className="h-9 text-[11px] font-semibold uppercase tracking-wide">Product</TableHead>
            {FACTORS.map((f) => (
              <TableHead key={f.key} className="h-9 text-right text-[11px] font-semibold uppercase tracking-wide">
                {f.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.map((r) => (
            <TableRow
              key={r.product_id}
              className={cn("h-9 cursor-pointer", r.product_id === target && "bg-primary/5")}
              onClick={() => router.push(`/overview?target=${r.product_id}`)}
            >
              <TableCell className={cn("py-1.5 whitespace-nowrap", r.product_id === target ? "font-semibold" : "font-medium")}>
                {r.issuer} {r.product_name}
              </TableCell>
              {FACTORS.map((f) => {
                const c = r.cells[f.key];
                const ame = c?.ame_pp ?? null;
                const detail =
                  c && ame !== null
                    ? `AME ${ame >= 0 ? "+" : ""}${ame.toFixed(1)} pp · LPM ${c.lpm_pp !== null ? `${c.lpm_pp >= 0 ? "+" : ""}${c.lpm_pp.toFixed(1)} pp` : "n/a"} · p ${c.p_value !== null ? (c.p_value < 0.001 ? "<0.001" : c.p_value.toFixed(3)) : "n/a"}`
                    : "No estimate";
                return (
                  <TableCell key={f.key} className="p-0 text-right" style={cellStyle(ame)}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="px-3 py-1.5 font-mono text-xs tabnum">
                          {ame === null ? "—" : `${ame >= 0 ? "+" : ""}${ame.toFixed(1)}`}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        <div className="font-medium">{r.issuer} {r.product_name}</div>
                        <div>{f.label}</div>
                        <div className="font-mono text-xs">{detail}</div>
                      </TooltipContent>
                    </Tooltip>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
