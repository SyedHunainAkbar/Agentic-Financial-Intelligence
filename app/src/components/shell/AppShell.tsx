"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Sidebar, SidebarNav } from "./Sidebar";
import { TargetSwitcher } from "./TargetSwitcher";
import { CommandPalette } from "./CommandPalette";
import { ThemeToggle } from "./ThemeToggle";
import { StatusDots } from "./StatusDots";
import { FooterBar } from "./FooterBar";
import { GuidedDemo } from "./GuidedDemo";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import type { Target } from "@/lib/targets-shared";
import type { FooterMeta } from "./FooterBar";

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="AFI home">
      <span className="grid size-7 place-items-center rounded-md bg-primary font-mono text-xs font-bold tracking-wide text-primary-foreground">
        AFI
      </span>
      <span className="hidden text-sm font-semibold sm:inline">Agentic Financial Intelligence</span>
    </Link>
  );
}

export function AppShell({
  targets,
  footer,
  children,
}: {
  targets: Target[];
  footer: FooterMeta;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Open navigation">
              <Menu className="size-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-64 p-0">
            <SheetHeader className="border-b px-4 py-3">
              <SheetTitle className="text-sm">Navigation</SheetTitle>
            </SheetHeader>
            <Suspense fallback={null}>
              <SidebarNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
            </Suspense>
          </SheetContent>
        </Sheet>

        <Logo />
        <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

        <Suspense fallback={null}>
          <TargetSwitcher targets={targets} />
        </Suspense>

        <Badge variant="outline" className="hidden h-6 border-warning/40 font-mono text-[10px] font-semibold tracking-wide text-warning sm:inline-flex">
          PROD
        </Badge>

        <div className="ml-auto flex items-center gap-2">
          <Suspense fallback={null}>
            <GuidedDemo />
          </Suspense>
          <Suspense fallback={null}>
            <CommandPalette targets={targets} />
          </Suspense>
          <ThemeToggle />
          <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />
          <StatusDots />
        </div>
      </header>

      <Suspense fallback={null}>
        <KeyboardShortcuts />
      </Suspense>

      <div className="flex flex-1">
        <Suspense fallback={null}>
          <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <main className="flex-1">
            <div id="page-content" className="w-full px-6 py-5">{children}</div>
          </main>
          <FooterBar meta={footer} />
        </div>
      </div>
    </div>
  );
}
