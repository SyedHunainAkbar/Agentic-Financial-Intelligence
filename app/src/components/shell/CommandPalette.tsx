"use client";
import { useEffect, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { Crosshair, Moon, Sun, Search } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { NAV } from "@/lib/nav";
import type { Target } from "@/lib/targets-shared";
import { DEFAULT_TARGET } from "@/lib/targets-shared";

export function CommandPalette({ targets }: { targets: Target[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { setTheme } = useTheme();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  function run(fn: () => void) {
    setOpen(false);
    fn();
  }

  function navigate(href: string) {
    const qs = params.toString();
    router.push(qs ? `${href}?${qs}` : href);
  }

  function switchTarget(id: string) {
    const next = new URLSearchParams(params.toString());
    if (id === DEFAULT_TARGET) next.delete("target");
    else next.set("target", id);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-8 gap-2 px-2 text-muted-foreground"
        onClick={() => setOpen(true)}
        aria-label="Open command palette"
      >
        <Search className="size-3.5" />
        <span className="hidden text-xs md:inline">Search</span>
        <kbd className="pointer-events-none hidden select-none items-center gap-0.5 rounded border bg-muted px-1 font-mono text-[10px] font-medium md:inline-flex">
          <span>⌘</span>K
        </kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen} title="Command palette" description="Navigate, switch target, or change theme">
        <CommandInput placeholder="Type a command or search..." />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {NAV.map((group) => (
            <CommandGroup key={group.section} heading={group.section}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.href + item.label}
                  value={`${group.section} ${item.label}`}
                  onSelect={() => run(() => navigate(item.href))}
                >
                  <item.icon className="size-4" />
                  <span>{item.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandSeparator />
          <CommandGroup heading="Switch target">
            {targets.map((t) => (
              <CommandItem
                key={t.product_id}
                value={`target ${t.label}`}
                onSelect={() => run(() => switchTarget(t.product_id))}
              >
                <Crosshair className="size-4 text-primary" />
                <span>{t.label}</span>
                <CommandShortcut>{t.product_id}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Theme">
            <CommandItem value="theme dark" onSelect={() => run(() => setTheme("dark"))}>
              <Moon className="size-4" />
              <span>Dark mode</span>
            </CommandItem>
            <CommandItem value="theme light" onSelect={() => run(() => setTheme("light"))}>
              <Sun className="size-4" />
              <span>Light mode</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
