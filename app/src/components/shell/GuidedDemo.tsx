"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Step = { href: string; selector: string; title: string; text: string };

// Nine-step spotlight tour across the platform. Each step navigates to its page
// then highlights an element tagged with data-tour="...".
const STEPS: Step[] = [
  { href: "/scenarios", selector: '[data-tour="scenarios"]', title: "Scenarios", text: "Fifteen one-click paths across the platform. Every path ends in evidence, a refusal, or a human. Start here, then follow the tour." },
  { href: "/", selector: '[data-tour="briefing"]', title: "Executive Briefing", text: "The one-screen answer: how often AI assistants recommend the card, what drives it, and what a person must decide." },
  { href: "/", selector: '[data-tour="shelf-map"]', title: "AI Shelf Map", text: "Every tracked card by verified APR and AI recommendation rate. Price does not buy visibility." },
  { href: "/overview", selector: '[data-tour="profile-matrix"]', title: "Profile matrix", text: "Recommendation rate across the 2^4 consumer-priority profiles, with Wilson intervals on hover." },
  { href: "/ask", selector: '[data-tour="authority-reject"]', title: "Authority guardrail", text: "Requests to change price or contact customers are rejected before any model runs. Measurement only." },
  { href: "/chat", selector: '[data-tour="chat-suggestions"]', title: "Evidence Chat", text: "Grounded answers cited to measured runs and verified rates, with a numeric-fidelity check." },
  { href: "/pricing", selector: '[data-tour="red-flags"]', title: "Pricing red flag", text: "A change of state raises a flag, routes to a human, and is emailed once. Decision authority is human only." },
  { href: "/pricing", selector: '[data-tour="outlook-tab"]', title: "APR Outlook", text: "Rank under Hold, Cut and Hike FOMC scenarios. Fed moves pass through about one for one." },
  { href: "/actions", selector: '[data-tour="review"]', title: "Human review", text: "The agent proposes, deterministic controls check it, and a person approves, revises, rejects or escalates." },
  { href: "/orchestration", selector: '[data-tour="live-queue"]', title: "Orchestration", text: "Four workflows pull work from Postgres. The app never calls n8n, so the orchestrator is never exposed." },
];

function Spotlight({ rect }: { rect: DOMRect | null }) {
  // Four dim panels around the target rect create a cutout without SVG masks.
  const pad = 8;
  if (!rect) return <div className="fixed inset-0 z-[90] bg-background/70" />;
  const top = Math.max(0, rect.top - pad);
  const left = Math.max(0, rect.left - pad);
  const right = rect.right + pad;
  const bottom = rect.bottom + pad;
  const panel = "fixed z-[90] bg-background/70 transition-all duration-150";
  return (
    <>
      <div className={panel} style={{ top: 0, left: 0, right: 0, height: top }} />
      <div className={panel} style={{ top: bottom, left: 0, right: 0, bottom: 0 }} />
      <div className={panel} style={{ top, left: 0, width: left, height: bottom - top }} />
      <div className={panel} style={{ top, left: right, right: 0, height: bottom - top }} />
      <div
        className="pointer-events-none fixed z-[91] rounded-md ring-2 ring-primary transition-all duration-150"
        style={{ top, left, width: right - left, height: bottom - top }}
      />
    </>
  );
}

export function GuidedDemo() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const demoParam = params.get("demo");
  const active = demoParam !== null;
  const index = Math.min(Math.max(Number(demoParam) || 0, 0), STEPS.length - 1);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState<{ top: number; left: number } | null>(null);

  const step = STEPS[index];

  const setStep = useCallback(
    (i: number) => {
      const next = new URLSearchParams(params.toString());
      next.set("demo", String(i));
      router.push(`${STEPS[i].href}?${next.toString().replace(/demo=\d+/, `demo=${i}`)}`);
    },
    [params, router]
  );

  const start = () => {
    const next = new URLSearchParams(params.toString());
    next.set("demo", "0");
    router.push(`${STEPS[0].href}?${next.toString()}`);
  };

  const exit = useCallback(() => {
    const next = new URLSearchParams(params.toString());
    next.delete("demo");
    router.push(next.toString() ? `${pathname}?${next}` : pathname);
    setRect(null);
  }, [params, pathname, router]);

  // Locate and track the highlighted element for the current step.
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let tries = 0;
    const locate = () => {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setRect(el.getBoundingClientRect());
      } else if (tries++ < 40) {
        raf = requestAnimationFrame(locate);
      } else {
        setRect(null); // element not on this page yet; dim the whole screen
      }
    };
    locate();
    const onMove = () => {
      const el = document.querySelector(step.selector) as HTMLElement | null;
      if (el) setRect(el.getBoundingClientRect());
    };
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [active, step, pathname]);

  // Arrow-key navigation and Escape to exit.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (index < STEPS.length - 1) setStep(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (index > 0) setStep(index - 1);
      } else if (e.key === "Escape") {
        exit();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, index, setStep, exit]);

  // Position the floating card relative to the highlighted element: below when
  // there is room, otherwise above; docked bottom-center when the element is
  // taller than 60% of the viewport or when there is no element. Always clamped
  // inside the viewport with a 16px margin and top >= 72px (under the top bar).
  useLayoutEffect(() => {
    if (!active) return;
    const MARGIN = 16;
    const TOP_MIN = 72;
    const GAP = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const card = cardRef.current;
    const w = card?.offsetWidth ?? Math.min(420, vw - 2 * MARGIN);
    const h = card?.offsetHeight ?? 220;

    // No element, or element too tall: dock bottom-center.
    if (!rect || rect.height > vh * 0.6) {
      setCardPos({ top: vh - h - MARGIN, left: Math.round((vw - w) / 2) });
      return;
    }

    const roomBelow = vh - rect.bottom - GAP;
    const roomAbove = rect.top - GAP;
    let top: number;
    if (roomBelow >= h + MARGIN) top = rect.bottom + GAP;
    else if (roomAbove >= h + MARGIN) top = rect.top - GAP - h;
    else top = vh - h - MARGIN; // neither side fits: pin to the bottom

    // Horizontally center on the element, then clamp.
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.min(Math.max(left, MARGIN), vw - w - MARGIN);
    top = Math.min(Math.max(top, TOP_MIN), vh - h - MARGIN);
    setCardPos({ top: Math.round(top), left: Math.round(left) });
  }, [active, rect, index]);

  if (!active) {
    return (
      <Button variant="outline" size="sm" className="hidden h-8 gap-1.5 sm:inline-flex" onClick={start}>
        <Play className="size-3.5" />
        Demo
      </Button>
    );
  }

  return (
    <>
      <Spotlight rect={rect} />
      <div
        ref={cardRef}
        className="fixed z-[95] w-[min(92vw,420px)] rounded-lg border bg-popover p-4 shadow-xl"
        style={cardPos ? { top: cardPos.top, left: cardPos.left } : { top: 72, left: 16, visibility: "hidden" }}
      >
        <div className="flex items-center justify-between">
          <span className="eyebrow">Guided tour · {index + 1}/{STEPS.length}</span>
          <button onClick={exit} aria-label="Exit tour" className="text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>
        <h3 className="mt-2 text-sm font-semibold">{step.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
        <div className="mt-3 flex items-center justify-between">
          <div className="flex gap-1">
            {STEPS.map((_, i) => (
              <span key={i} className={`h-1 w-5 rounded-full ${i === index ? "bg-primary" : "bg-border"}`} />
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="xs" disabled={index === 0} onClick={() => setStep(index - 1)} className="gap-1">
              <ArrowLeft className="size-3" />
              Back
            </Button>
            {index < STEPS.length - 1 ? (
              <Button size="xs" onClick={() => setStep(index + 1)} className="gap-1">
                Next
                <ArrowRight className="size-3" />
              </Button>
            ) : (
              <Button size="xs" onClick={exit}>
                Finish
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
