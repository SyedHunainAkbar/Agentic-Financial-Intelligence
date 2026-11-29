import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  LineChart,
  Microscope,
  DollarSign,
  MessageSquare,
  MessagesSquare,
  Workflow,
  Bot,
  Coins,
  ClipboardCheck,
  ShieldCheck,
  Network,
  Sparkles,
  PlayCircle,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };
export type NavGroup = { section: string; items: NavItem[] };

// Sidebar grouped per the design system: Analyze, Operate, Govern.
// /market is the landing page; /overview is the per-target executive summary.
export const NAV: NavGroup[] = [
  {
    section: "Analyze",
    items: [
      { href: "/", label: "Briefing", icon: Sparkles },
      { href: "/market", label: "Market", icon: LineChart },
      { href: "/overview", label: "Overview", icon: LayoutDashboard },
      { href: "/intelligence", label: "Intelligence", icon: Microscope },
      { href: "/pricing", label: "Pricing", icon: DollarSign },
    ],
  },
  {
    section: "Operate",
    items: [
      { href: "/scenarios", label: "Scenarios", icon: PlayCircle },
      { href: "/ask", label: "Ask AFI", icon: MessageSquare },
      { href: "/chat", label: "Evidence Chat", icon: MessagesSquare },
      { href: "/agents", label: "Agent Trace", icon: Bot },
      { href: "/actions", label: "Actions", icon: ClipboardCheck },
    ],
  },
  {
    section: "Govern",
    items: [
      { href: "/orchestration", label: "Orchestration", icon: Workflow },
      { href: "/governance", label: "Governance", icon: ShieldCheck },
      { href: "/economics", label: "Unit economics", icon: Coins },
      { href: "/architecture", label: "Architecture", icon: Network },
    ],
  },
];

export const NAV_FLAT: NavItem[] = NAV.flatMap((g) => g.items);
