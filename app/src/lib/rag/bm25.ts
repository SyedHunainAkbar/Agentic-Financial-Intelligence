// Pure BM25 ranking, with no server-only imports so it is unit-testable.

export type RankDoc = { id: string; title: string; text: string };

function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => t.length > 1);
}

export function bm25Rank<T extends RankDoc>(docs: T[], query: string): { doc: T; score: number }[] {
  const k1 = 1.5;
  const b = 0.75;
  const docTokens = docs.map((d) => tokenize(`${d.title} ${d.text}`));
  const docLen = docTokens.map((t) => t.length);
  const avgdl = docLen.reduce((s, n) => s + n, 0) / (docLen.length || 1);
  const N = docs.length;

  const df = new Map<string, number>();
  for (const toks of docTokens) {
    for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const idf = (t: string) => {
    const n = df.get(t) ?? 0;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  };

  const qTerms = [...new Set(tokenize(query))];
  const scored = docs.map((doc, i) => {
    const toks = docTokens[i];
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const qt of qTerms) {
      const f = tf.get(qt) ?? 0;
      if (f === 0) continue;
      const denom = f + k1 * (1 - b + (b * docLen[i]) / avgdl);
      score += idf(qt) * ((f * (k1 + 1)) / denom);
    }
    return { doc, score };
  });
  return scored.sort((a, b2) => b2.score - a.score);
}
