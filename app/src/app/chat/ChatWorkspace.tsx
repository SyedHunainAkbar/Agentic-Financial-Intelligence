"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bot,
  Check,
  Copy,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ChartCard } from "@/components/ChartCard";
import { ChatMiniChart, type MiniChartSpec } from "@/components/ChatMiniChart";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { post } from "@/lib/client";
import { cn } from "@/lib/utils";
import { DEFAULT_TARGET } from "@/lib/targets-shared";

type PackItem = { id: string; label: string; value: string; detail?: string };
type Assistant = {
  role: "assistant";
  content: string;
  mode: "AI" | "Grounded";
  citations: string[];
  numeric_check: boolean;
  chart?: MiniChartSpec;
  pack: PackItem[];
  rating?: 1 | -1;
};
type Msg = { role: "user"; content: string } | Assistant;

const SUGGESTIONS = [
  "Why does this card lose rewards seekers?",
  "Which card does AI favor most, and why?",
  "Are we the highest rate in our group?",
  "What happens if the Fed cuts twice?",
  "What should we test next?",
  "Explain this to an executive in three bullets.",
];

export function ChatWorkspace({ target, label, evidence }: { target: string; label: string; evidence: string }) {
  const params = useSearchParams();
  const activeTarget = params.get("target") ?? target ?? DEFAULT_TARGET;

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetItem, setSheetItem] = useState<PackItem | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lastAssistant = [...messages].reverse().find((m): m is Assistant => m.role === "assistant");

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setError(null);
    setInput("");
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, target: activeTarget, history }),
        signal: ac.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Request failed.");
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.answer,
            mode: data.mode,
            citations: data.citations ?? [],
            numeric_check: !!data.numeric_check,
            chart: data.chart,
            pack: data.pack ?? [],
          },
        ]);
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") setError("Network error.");
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    setBusy(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send(input);
    }
  }

  async function copy(text: string, i: number) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  async function rate(i: number, rating: 1 | -1) {
    const m = messages[i];
    if (m.role !== "assistant") return;
    setMessages((prev) => prev.map((x, j) => (j === i && x.role === "assistant" ? { ...x, rating } : x)));
    const lastUser = [...messages.slice(0, i)].reverse().find((x) => x.role === "user");
    await post("/api/chat/feedback", {
      target: activeTarget,
      question: lastUser?.content ?? "",
      mode: m.mode,
      rating,
      numeric_check: m.numeric_check,
    });
  }

  return (
    <div className="grid h-[calc(100vh-3.5rem-1.5rem-2.5rem)] grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
      {/* Conversation */}
      <div className="flex min-h-0 flex-col rounded-md border bg-card">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col justify-center gap-4">
              <div className="text-center">
                <Sparkles className="mx-auto size-6 text-primary" />
                <h2 className="mt-2 text-base font-semibold">Ask the evidence</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Grounded answers about {label}, cited to measured runs and verified rates. Decision authority is human only.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-tour="chat-suggestions">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-md border px-3 py-2 text-left text-sm transition-colors hover:border-primary/50 hover:bg-accent"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-4">
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="flex items-start justify-end gap-2">
                    <div className="max-w-[80%] rounded-md bg-primary/10 px-3 py-2 text-sm">{m.content}</div>
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-muted">
                      <User className="size-3.5" />
                    </span>
                  </div>
                ) : (
                  <div key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                      <Bot className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant={m.mode === "AI" ? "default" : "outline"} className="gap-1">
                          {m.mode === "AI" ? <Sparkles className="size-3" /> : <ShieldCheck className="size-3" />}
                          {m.mode}
                        </Badge>
                        <Badge variant={m.numeric_check ? "outline" : "secondary"} className={cn("gap-1", m.numeric_check ? "text-good" : "text-warning")}>
                          {m.numeric_check ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}
                          {m.numeric_check ? "Numbers verified" : "Check numbers"}
                        </Badge>
                      </div>
                      <div className="text-sm whitespace-pre-wrap leading-relaxed">{m.content}</div>

                      {m.chart && m.chart.rows.length > 0 && (
                        <div className="mt-3">
                          <ChartCard
                            title={m.chart.title}
                            chart={<ChatMiniChart spec={m.chart} />}
                            columns={m.chart.columns}
                            rows={m.chart.rows}
                            csvFilename="chat-chart.csv"
                          />
                        </div>
                      )}

                      {m.citations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.citations.map((id) => {
                            const item = m.pack.find((p) => p.id === id);
                            return (
                              <button
                                key={id}
                                onClick={() => item && setSheetItem(item)}
                                className="rounded-full border px-2 py-0.5 font-mono text-[11px] transition-colors hover:border-primary/50 hover:text-primary"
                                title={item?.label}
                              >
                                {id}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-1">
                        <Button variant="ghost" size="icon-xs" aria-label="Copy answer" onClick={() => copy(m.content, i)}>
                          {copied === i ? <Check className="size-3.5 text-good" /> : <Copy className="size-3.5" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Helpful"
                          className={cn(m.rating === 1 && "text-good")}
                          onClick={() => rate(i, 1)}
                        >
                          <ThumbsUp className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Not helpful"
                          className={cn(m.rating === -1 && "text-destructive")}
                          onClick={() => rate(i, -1)}
                        >
                          <ThumbsDown className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              )}
              {busy && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="grid size-6 place-items-center rounded-full bg-primary/15 text-primary">
                    <Bot className="size-3.5" />
                  </span>
                  Thinking…
                </div>
              )}
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t p-3">
          {error && <div className="mb-2 rounded-md border-l-2 border-l-destructive bg-destructive/10 px-3 py-1.5 text-xs text-destructive">{error}</div>}
          <div className="relative">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, 1000))}
              onKeyDown={onKeyDown}
              maxLength={1000}
              rows={2}
              placeholder="Ask about this card's AI recommendation performance…"
              className="w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 pr-24 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
            <div className="absolute right-2 bottom-2 flex items-center gap-1">
              {busy ? (
                <Button size="sm" variant="outline" onClick={stop} className="gap-1.5">
                  <Square className="size-3.5" />
                  Stop
                </Button>
              ) : (
                <Button size="sm" onClick={() => send(input)} disabled={!input.trim()} className="gap-1.5">
                  <Send className="size-3.5" />
                  Send
                </Button>
              )}
            </div>
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
            <span>⌘/Ctrl + Enter to send</span>
            <span className="font-mono tabnum">{input.length}/1000</span>
          </div>
        </div>
      </div>

      {/* Context rail (>=1280px) */}
      <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto xl:flex">
        <Card className="gap-0">
          <CardContent className="pt-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Active target</div>
            <div className="mt-1 text-sm font-semibold">{label}</div>
            <div className="mt-2 flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Evidence</span>
              <Badge variant={evidence === "SUFFICIENT" ? "outline" : "secondary"} className={evidence === "SUFFICIENT" ? "text-primary" : ""}>
                {evidence}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="flex min-h-0 flex-1 flex-col gap-0">
          <CardContent className="flex min-h-0 flex-1 flex-col pt-4">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Evidence cited last answer</div>
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
              {lastAssistant && lastAssistant.pack.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {lastAssistant.pack.map((p) => (
                    <li key={p.id}>
                      <button onClick={() => setSheetItem(p)} className="w-full rounded-md border p-2 text-left transition-colors hover:border-primary/50">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-primary">{p.id}</span>
                          <span className="truncate text-xs font-medium">{p.label}</span>
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{p.value}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Citations from the last answer appear here.</p>
              )}
            </div>
          </CardContent>
        </Card>
      </aside>

      {/* Citation sheet */}
      <Sheet open={!!sheetItem} onOpenChange={(o) => !o && setSheetItem(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <span className="font-mono text-sm text-primary">{sheetItem?.id}</span>
              {sheetItem?.label}
            </SheetTitle>
            <SheetDescription>Evidence item from the context pack, read live from the system of record.</SheetDescription>
          </SheetHeader>
          {sheetItem && (
            <div className="space-y-3 px-4 pb-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Value</div>
                <div className="mt-1 font-mono text-sm tabnum">{sheetItem.value}</div>
              </div>
              {sheetItem.detail && (
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Detail</div>
                  <div className="mt-1 text-sm text-muted-foreground">{sheetItem.detail}</div>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
