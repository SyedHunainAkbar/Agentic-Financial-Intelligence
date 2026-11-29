"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";

const NAV_KEYS: Record<string, { href: string; label: string }> = {
  m: { href: "/market", label: "Market" },
  o: { href: "/overview", label: "Overview" },
  p: { href: "/pricing", label: "Pricing" },
  c: { href: "/chat", label: "Evidence Chat" },
  a: { href: "/actions", label: "Actions" },
  b: { href: "/", label: "Briefing" },
};

// Global keyboard shortcuts: "?" opens this sheet; g then m/o/p/c/a/b navigates.
export function KeyboardShortcuts() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    let awaitingG = false;
    let gTimer: ReturnType<typeof setTimeout> | null = null;

    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
    };

    const onKey = (e: KeyboardEvent) => {
      if (isTyping() || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (e.key === "g") {
        awaitingG = true;
        if (gTimer) clearTimeout(gTimer);
        gTimer = setTimeout(() => (awaitingG = false), 800);
        return;
      }
      if (awaitingG) {
        const dest = NAV_KEYS[e.key.toLowerCase()];
        awaitingG = false;
        if (dest) {
          e.preventDefault();
          const qs = params.toString();
          router.push(qs ? `${dest.href}?${qs}` : dest.href);
        }
      }
    };

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (gTimer) clearTimeout(gTimer);
    };
  }, [router, params]);

  const rows: [string, string][] = [
    ["?", "Show this help"],
    ["g then b", "Go to Briefing"],
    ["g then m", "Go to Market"],
    ["g then o", "Go to Overview"],
    ["g then p", "Go to Pricing"],
    ["g then c", "Go to Evidence Chat"],
    ["g then a", "Go to Actions"],
    ["⌘/Ctrl K", "Command palette"],
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>Keyboard shortcuts</SheetTitle>
          <SheetDescription>Navigate the platform without the mouse.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-1.5 px-4 pb-4">
          {rows.map(([k, label]) => (
            <div key={k} className="flex items-center justify-between gap-4 rounded-md px-1 py-1.5 text-sm">
              <span className="text-muted-foreground">{label}</span>
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
