"use client";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelLeftClose, PanelLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV } from "@/lib/nav";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const AUTHOR_URL = "https://github.com/SyedHunainAkbar";
const AUTHOR_AVATAR = "https://github.com/SyedHunainAkbar.png";

function AuthorCard({ collapsed }: { collapsed: boolean }) {
  const avatar = (
    <Image
      src={AUTHOR_AVATAR}
      alt="Syed Hunain Akbar"
      width={28}
      height={28}
      className="size-7 shrink-0 rounded-full border"
    />
  );
  if (collapsed) {
    return (
      <div className="flex justify-center border-t p-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" aria-label="Syed Hunain Akbar on GitHub">
              {avatar}
            </a>
          </TooltipTrigger>
          <TooltipContent side="right">Syed Hunain Akbar · GitHub</TooltipContent>
        </Tooltip>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5 border-t p-3">
      {avatar}
      <div className="min-w-0">
        <div className="truncate text-sm font-medium">Syed Hunain Akbar</div>
        <a
          href={AUTHOR_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          Built by · GitHub
        </a>
      </div>
    </div>
  );
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const qs = params.toString();

  return (
    <nav className="flex flex-col gap-4 py-3" aria-label="Primary">
      {NAV.map((group) => (
        <div key={group.section}>
          {!collapsed && (
            <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.section}
            </div>
          )}
          <ul className="flex flex-col gap-0.5 px-2">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const href = qs ? `${item.href}?${qs}` : item.href;
              const link = (
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
                    collapsed && "justify-center px-0",
                    active
                      ? "bg-sidebar-accent text-primary"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                  )}
                >
                  <item.icon className="size-4 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              );
              return (
                <li key={item.href + item.label}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <aside
      className={cn(
        "sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 border-r bg-sidebar transition-[width] duration-200 md:flex md:flex-col",
        collapsed ? "w-14" : "w-60"
      )}
    >
      <div className="flex-1 overflow-y-auto">
        <SidebarNav collapsed={collapsed} />
      </div>
      <AuthorCard collapsed={collapsed} />
      <div className={cn("border-t p-2", collapsed ? "flex justify-center" : "")}>
        <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          {collapsed ? <PanelLeft className="size-4" /> : <PanelLeftClose className="size-4" />}
        </Button>
      </div>
    </aside>
  );
}
