import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAiUsageSummary } from "@/lib/ai-usage";

// AI analyst usage, read from afi.ai_usage. Server component; degrades to a
// muted empty state if the ledger is empty or unavailable.
export async function AiUsageCard() {
  const u = await getAiUsageSummary();

  return (
    <Card className="mt-4 gap-0">
      <CardHeader className="pb-0">
        <CardTitle className="text-sm font-semibold">AI analyst usage</CardTitle>
        <p className="text-xs text-muted-foreground">
          Live counts from the AI usage ledger. Cost uses the same list-price assumptions as above.
        </p>
      </CardHeader>
      <CardContent className="pt-3">
        {!u || u.answers === 0 ? (
          <p className="text-sm text-muted-foreground">No AI answers recorded yet. Ask a question in Evidence Chat with AI analyst mode on.</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
            <div>
              <dt className="eyebrow">AI answers</dt>
              <dd className="mt-1 font-mono text-xl tabnum">{u.aiAnswers.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="eyebrow">Tokens</dt>
              <dd className="mt-1 font-mono text-xl tabnum">{u.totalTokens.toLocaleString()}</dd>
            </div>
            <div>
              <dt className="eyebrow">Cost</dt>
              <dd className="mt-1 font-mono text-xl tabnum">${u.costUsd.toFixed(2)}</dd>
            </div>
            <div>
              <dt className="eyebrow">Fallback rate</dt>
              <dd className="mt-1 font-mono text-xl tabnum">{(u.fallbackRate * 100).toFixed(0)}%</dd>
            </div>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
