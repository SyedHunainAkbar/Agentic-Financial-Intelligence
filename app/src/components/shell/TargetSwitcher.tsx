"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Check, ChevronsUpDown, Crosshair } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Target } from "@/lib/targets-shared";
import { DEFAULT_TARGET } from "@/lib/targets-shared";

export function useActiveTargetId() {
  const params = useSearchParams();
  return params.get("target") ?? DEFAULT_TARGET;
}

export function TargetSwitcher({ targets }: { targets: Target[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const activeId = params.get("target") ?? DEFAULT_TARGET;
  const active = targets.find((t) => t.product_id === activeId) ?? targets[0];

  function select(id: string) {
    const next = new URLSearchParams(params.toString());
    if (id === DEFAULT_TARGET) next.delete("target");
    else next.set("target", id);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 max-w-[360px] justify-start gap-2 font-normal" title={active?.label}>
          <Crosshair className="size-3.5 text-primary" />
          <span className="truncate">
            <span className="text-muted-foreground">Target: </span>
            <span className="font-medium">{active ? active.product_name : "Select"}</span>
            {active ? <span className="text-muted-foreground"> · {active.issuer}</span> : null}
          </span>
          <ChevronsUpDown className="ml-auto size-3.5 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-[300px] overflow-y-auto">
        {([
          ["SUFFICIENT", "Sufficient evidence (drivers estimated)"],
          ["INSUFFICIENT", "Insufficient evidence (visibility only)"],
        ] as const).map(([group, title], gi) => {
          const items = targets.filter((t) => (t.evidence ?? "SUFFICIENT") === group);
          if (!items.length) return null;
          return (
            <div key={group}>
              {gi > 0 && <DropdownMenuSeparator />}
              <DropdownMenuLabel className="text-xs text-muted-foreground">{title}</DropdownMenuLabel>
              {items.map((t) => (
                <DropdownMenuItem key={t.product_id} onSelect={() => select(t.product_id)} className="gap-2">
                  <Check className={cn("size-4", t.product_id === activeId ? "opacity-100 text-primary" : "opacity-0")} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm">{t.product_name}</span>
                    <span className="text-xs text-muted-foreground">{t.issuer}</span>
                  </span>
                  {t.runs ? (
                    <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{t.recommended}/{t.runs}</span>
                  ) : null}
                </DropdownMenuItem>
              ))}
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
