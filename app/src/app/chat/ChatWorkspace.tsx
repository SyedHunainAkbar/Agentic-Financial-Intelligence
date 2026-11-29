"use client";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bot,
  Check,
  Copy,
  Layers,
  Link2,
  ListChecks,
  Send,
  Shuffle,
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
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DEFAULT_TARGET } from "@/lib/targets-shared";
import { QUESTION_LIBRARY, renderQuestion, type LibraryTheme } from "@/lib/question-library";
import { DEMO_TOUR_QUESTIONS } from "@/lib/scenarios";

// Pick a sensible peer label different from the active target for {peer}.
function pickPeer(target: string): string {
  return target === "capone_quicksilver" ? "Wells Fargo Active Cash" : "Capital One Quicksilver";
}

type PackItem = { id: string; label: string; value: string; detail?: string };
type Source = { id: string; title: string; source: string; score: number; bm25Rank: number; vecRank: number | null };
type Step = { tool: string; args: Record<string, unknown>; rowCount: number; ms: number; summary: string };
type Assistant = {
  role: "assistant";
  content: string;
  mode: "AI" | "Grounded";
  agent_status?: "Verified" | "Fell back";
  citations: string[];
  numeric_check: boolean;
  chart?: MiniChartSpec;
  pack: PackItem[];
  sources?: Source[];
  steps?: Step[];
  retrieval_mode?: "lexical" | "hybrid";
  model?: string;
  latency_ms?: number;
  tokens?: number;
  cost_usd?: number;
  notice?: string;
  verified_grounded?: string;
  show_review_queue?: boolean;
  followups?: string[];
  rating?: 1 | -1;
};
type Msg = { role: "user"; content: string } | Assistant;

const SUGGESTIONS = [
  "Why does this card lose rewards seekers?",
  "Which card does AI favor most, and why?",
  "Are we the highest rate in our group?",
  "What happens if the Fed cuts twice?",
  "Should we cut our APR to 17.99%?",
  "Explain this to an executive in three bullets.",
];

// Three follow-ups per answer, keyed loosely by the question's theme.
function followupsFor(q: string): string[] {
  const s = q.toLowerCase();
  if (/rate|apr|pric|highest/.test(s)) return ["What happens if the Fed cuts twice?", "How does this compare to the peer leader?", "Are there any open pricing red flags?"];
  if (/fed|cut|hike|outlook|forecast/.test(s)) return ["How much passes through to our APR?", "Is the pass-through stable enough to trust?", "Are we the highest rate in our group?"];
  if (/lose|reward|driver|why|drives/.test(s)) return ["Which segments does this card win?", "Are these effects statistically significant?", "Give me the executive brief."];
  if (/cost|token|economic/.test(s)) return ["What is the cost per run?", "How much to double the sample?", "Is AFI cheaper than doing this by hand?"];
  return ["Give me the executive brief.", "Are we the highest rate in our group?", "Why does this card lose rewards seekers?"];
}

export function ChatWorkspace({ target, label, evidence }: { target: string; label: string; evidence: string }) {
  const params = useSearchParams();
  const activeTarget = params.get("target") ?? target ?? DEFAULT_TARGET;
  const urlMode = params.get("mode") === "ai" ? "ai" : "grounded";

  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheetItem, setSheetItem] = useState<PackItem | null>(null);
  const [sourcesFor, setSourcesFor] = useState<Assistant | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [mode, setMode] = useState<"grounded" | "ai">(urlMode);
  const didDeepLink = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lastAssistant = [...messages].reverse().find((m): m is Assistant => m.role === "assistant");

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  // Deep link: /chat?q=<id>&target=&mode= runs the library question once.
  useEffect(() => {
    if (didDeepLink.current) return;
    const qid = params.get("q");
    if (!qid) return;
    didDeepLink.current = true;
    const lq = QUESTION_LIBRARY.find((x) => x.id === qid);
    if (lq) {
      const text = renderQuestion(lq, label, pickPeer(activeTarget));
      // Use the URL mode for this deep-linked run.
      void send(text, urlMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send(text: string, forceMode?: "grounded" | "ai") {
    const q = text.trim();
    if (!q || busy) return;
    setError(null);
    setInput("");
    const useMode = forceMode ?? mode;
    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setBusy(true);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, target: activeTarget, history, mode: useMode }),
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
            agent_status: data.agent_status,
            citations: data.citations ?? [],
            numeric_check: !!data.numeric_check,
            chart: data.chart,
            pack: data.pack ?? [],
            sources: data.sources ?? [],
            steps: data.steps ?? [],
            retrieval_mode: data.retrieval_mode,
            model: data.model,
            latency_ms: data.latency_ms,
            tokens: data.tokens,
            cost_usd: data.cost_usd,
            notice: data.notice,
            verified_grounded: data.verified_grounded,
            show_review_queue: data.show_review_queue,
            followups: followupsFor(q),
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

  // Copy link reproduces an answer: the user question before this assistant
  // message is matched to a library id when possible; otherwise the raw text.
  async function copyLink(i: number) {
    const m = messages[i];
    if (m.role !== "assistant") return;
    const lastUser = [...messages.slice(0, i)].reverse().find((x) => x.role === "user");
    const qtext = lastUser?.content ?? "";
    const lib = QUESTION_LIBRARY.find((x) => renderQuestion(x, label, pickPeer(activeTarget)) === qtext);
    const url = new URL(window.location.origin + "/chat");
    if (lib) url.searchParams.set("q", lib.id);
    else url.searchParams.set("qt", qtext);
    url.searchParams.set("target", activeTarget);
    url.searchParams.set("mode", m.mode === "AI" ? "ai" : "grounded");
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success("Link copied", { description: "Reproduces this answer." });
    } catch {
      toast.error("Clipboard blocked");
    }
  }

  function surprise() {
    const pool = QUESTION_LIBRARY;
    const lq = pool[Math.floor(Math.random() * pool.length)];
    send(renderQuestion(lq, label, pickPeer(activeTarget)));
  }

  async function runDemoTour() {
    for (const step of DEMO_TOUR_QUESTIONS) {
      const lq = QUESTION_LIBRARY.find((x) => x.id === step.q);
      if (lq) {
        await send(renderQuestion(lq, label, pickPeer(activeTarget)), step.mode);
      }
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
    <div className="grid h-[calc(100vh-3.5rem-1.5rem-2.5rem)] grid-cols-1 gap-4 lg:grid-cols-[280px_1fr] xl:grid-cols-[280px_1fr_300px]">
      {/* Library panel (left) */}
      <LibraryPanel
        onPick={(text) => send(text)}
        onSurprise={surprise}
        onDemoTour={runDemoTour}
        cardLabel={label}
        peerLabel={pickPeer(activeTarget)}
      />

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
                        {m.agent_status && (
                          <Badge variant="outline" className={cn("gap-1", m.agent_status === "Verified" ? "text-good" : "text-warning")}>
                            {m.agent_status}
                          </Badge>
                        )}
                        {m.model && <span className="font-mono text-[11px] text-muted-foreground">{m.model}</span>}
                        {typeof m.latency_ms === "number" && <span className="font-mono text-[11px] tabnum text-muted-foreground">{m.latency_ms} ms</span>}
                        {typeof m.tokens === "number" && m.tokens > 0 && <span className="font-mono text-[11px] tabnum text-muted-foreground">{m.tokens.toLocaleString()} tok</span>}
                        {typeof m.cost_usd === "number" && m.cost_usd > 0 && <span className="font-mono text-[11px] tabnum text-muted-foreground">${m.cost_usd.toFixed(4)}</span>}
                      </div>
                      {m.notice && (
                        <div className="mb-2 rounded-md border-l-2 border-l-warning bg-warning/10 px-2.5 py-1.5 text-xs text-foreground/80">{m.notice}</div>
                      )}
                      <div className="text-sm whitespace-pre-wrap leading-relaxed">{m.content}</div>

                      {!m.numeric_check && m.verified_grounded && (
                        <details className="mt-2 rounded-md border">
                          <summary className="cursor-pointer px-3 py-1.5 text-xs font-medium">Verified grounded answer</summary>
                          <div className="border-t px-3 py-2 text-sm whitespace-pre-wrap leading-relaxed text-muted-foreground">{m.verified_grounded}</div>
                        </details>
                      )}

                      {m.show_review_queue && (
                        <div className="mt-2">
                          <ReviewQueueButton />
                          <p className="mt-1 text-[11px] text-muted-foreground">AFI recommends; humans decide.</p>
                        </div>
                      )}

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

                      {m.steps && m.steps.length > 0 && (
                        <details className="mt-2 rounded-md border">
                          <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-medium">
                            <ListChecks className="size-3.5" />
                            Agent steps ({m.steps.length})
                          </summary>
                          <div className="border-t px-3 py-2">
                            <ol className="flex flex-col gap-1.5">
                              {m.steps.map((s, si) => (
                                <li key={si} className="flex items-start justify-between gap-2 text-xs">
                                  <span className="font-mono text-primary">{s.tool}</span>
                                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.summary}</span>
                                  <span className="font-mono tabnum text-muted-foreground">{s.rowCount} rows · {s.ms} ms</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        </details>
                      )}

                      {m.followups && m.followups.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.followups.map((f) => (
                            <button key={f} onClick={() => send(f)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                              {f}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="mt-2 flex items-center gap-1">
                        {m.sources && m.sources.length > 0 && (
                          <Button variant="ghost" size="icon-xs" aria-label="Sources" onClick={() => setSourcesFor(m)}>
                            <Layers className="size-3.5" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon-xs" aria-label="Copy link" onClick={() => copyLink(i)}>
                          <Link2 className="size-3.5" />
                        </Button>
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
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <div className="inline-flex overflow-hidden rounded-md border" role="group" aria-label="Answer mode">
              <button
                onClick={() => setMode("grounded")}
                className={cn("flex items-center gap-1 px-2 py-1 text-[11px]", mode === "grounded" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
                aria-pressed={mode === "grounded"}
              >
                <ShieldCheck className="size-3" /> Grounded
              </button>
              <button
                onClick={() => setMode("ai")}
                className={cn("flex items-center gap-1 border-l px-2 py-1 text-[11px]", mode === "ai" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
                aria-pressed={mode === "ai"}
              >
                <Sparkles className="size-3" /> AI analyst
              </button>
            </div>
            <div className="flex items-center gap-3">
              <span>⌘/Ctrl + Enter to send</span>
              <span className="font-mono tabnum">{input.length}/1000</span>
            </div>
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

      {/* Sources drawer */}
      <Sheet open={!!sourcesFor} onOpenChange={(o) => !o && setSourcesFor(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Layers className="size-4 text-primary" />
              Sources
            </SheetTitle>
            <SheetDescription>
              Retrieved documents, scores and the retrieval mode ({sourcesFor?.retrieval_mode ?? "lexical"}).
            </SheetDescription>
          </SheetHeader>
          {sourcesFor && (
            <div className="space-y-2 px-4 pb-4">
              {(sourcesFor.sources ?? []).map((s) => (
                <div key={s.id} className="rounded-md border p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium">{s.title}</span>
                    <span className="font-mono text-[11px] tabnum text-muted-foreground">{s.score.toFixed(4)}</span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="font-mono">{s.id}</span>
                    <span>·</span>
                    <span className="truncate">{s.source}</span>
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    BM25 #{s.bm25Rank}{s.vecRank !== null ? ` · vec #${s.vecRank}` : ""}
                  </div>
                </div>
              ))}
              {(sourcesFor.sources ?? []).length === 0 && <p className="text-xs text-muted-foreground">No retrieval recorded.</p>}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ReviewQueueButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        // Uses the existing passcode-guarded PROPOSE_ACTION job; a human then
        // approves the resulting proposal in Actions. Never writes a proposal
        // directly, and never changes pricing.
        const r = await post("/api/jobs", { job_type: "PROPOSE_ACTION", requested_by: "chat" });
        setBusy(false);
        if (r.ok) toast.success("Sent to review queue", { description: "A product owner approves it in Actions.", action: { label: "Actions →", onClick: () => (window.location.href = "/actions") } });
        else toast.error("Could not queue", { description: r.data?.error ?? "A passcode may be required." });
      }}
    >
      Send to review queue
    </Button>
  );
}

const THEMES: LibraryTheme[] = [
  "Market and competition",
  "Product drivers per card",
  "Pricing and red flags",
  "Rate outlook",
  "Refinancing and balance transfer",
  "Decisions and governance",
  "Unit economics",
  "Method and limits",
  "Executive briefs",
];

function LibraryPanel({
  onPick,
  onSurprise,
  onDemoTour,
  cardLabel,
  peerLabel,
}: {
  onPick: (text: string) => void;
  onSurprise: () => void;
  onDemoTour: () => void;
  cardLabel: string;
  peerLabel: string;
}) {
  const [theme, setTheme] = useState<LibraryTheme>(THEMES[0]);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const shown = QUESTION_LIBRARY.filter((x) => (q ? x.text.toLowerCase().includes(q) : x.theme === theme));

  return (
    <aside className="hidden min-h-0 flex-col rounded-md border bg-card lg:flex" data-tour="chat-suggestions">
      <div className="border-b p-3">
        <div className="flex items-center gap-2">
          <Button size="xs" variant="outline" className="flex-1 gap-1" onClick={onSurprise}>
            <Shuffle className="size-3" /> Surprise me
          </Button>
          <Button size="xs" variant="outline" className="flex-1 gap-1" onClick={onDemoTour}>
            <Sparkles className="size-3" /> Run demo tour
          </Button>
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search questions…"
          className="mt-2 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>
      {!q && (
        <div className="flex flex-wrap gap-1 border-b p-2">
          {THEMES.map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              className={cn("rounded px-1.5 py-0.5 text-[10px]", theme === t ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground")}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <ul className="flex flex-col gap-1">
          {shown.map((x) => (
            <li key={x.id}>
              <button
                onClick={() => onPick(renderQuestion(x, cardLabel, peerLabel))}
                className="w-full rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors hover:border-primary/50 hover:bg-accent"
                title={x.why}
              >
                {renderQuestion(x, cardLabel, peerLabel)}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 py-4 text-center text-xs text-muted-foreground">No questions match.</li>}
        </ul>
      </div>
    </aside>
  );
}
