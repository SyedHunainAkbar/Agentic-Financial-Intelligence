import "server-only";
import { buildCorpus, type RagDoc } from "./corpus";
import { bm25Rank as pureBm25 } from "./bm25";

// Retrieval: BM25 always; cosine similarity over endpoint embeddings when
// ASU_AI_EMBED_MODEL is set; fuse the two with reciprocal rank fusion and
// return the top 8. On a cold start with no embeddings, use lexical retrieval
// for that request. The embedding cache lives in memory.

export type Retrieved = { doc: RagDoc; score: number; bm25Rank: number; vecRank: number | null };
export type RetrievalResult = { mode: "lexical" | "hybrid"; docs: Retrieved[] };

const TOP_K = 8;

// BM25 lives in a pure module so it can be unit-tested without server-only.
export function bm25Rank(docs: RagDoc[], query: string): { doc: RagDoc; score: number }[] {
  return pureBm25(docs, query);
}

// ---- embeddings ----
const vecCache = new Map<string, number[]>();

function embedConfigured(): boolean {
  return !!(process.env.ASU_AI_BASE_URL && process.env.ASU_AI_API_KEY && process.env.ASU_AI_EMBED_MODEL);
}

async function embed(texts: string[]): Promise<number[][]> {
  const base = process.env.ASU_AI_BASE_URL!.replace(/\/$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${base}/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.ASU_AI_API_KEY}` },
      signal: controller.signal,
      body: JSON.stringify({ model: process.env.ASU_AI_EMBED_MODEL, input: texts }),
    });
    if (!res.ok) throw new Error(`embeddings ${res.status}`);
    const json: any = await res.json();
    return (json.data ?? []).map((d: any) => d.embedding as number[]);
  } finally {
    clearTimeout(timer);
  }
}

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

async function vectorRank(docs: RagDoc[], query: string): Promise<{ doc: RagDoc; score: number }[] | null> {
  if (!embedConfigured()) return null;
  try {
    // Embed any docs not yet cached, then the query.
    const missing = docs.filter((d) => !vecCache.has(d.id));
    if (missing.length) {
      const vecs = await embed(missing.map((d) => `${d.title}. ${d.text}`));
      missing.forEach((d, i) => { if (vecs[i]) vecCache.set(d.id, vecs[i]); });
    }
    const [qvec] = await embed([query]);
    if (!qvec) return null;
    return docs
      .map((doc) => ({ doc, score: vecCache.has(doc.id) ? cosine(qvec, vecCache.get(doc.id)!) : 0 }))
      .sort((a, b) => b.score - a.score);
  } catch {
    return null; // cold start or endpoint error: lexical only for this request
  }
}

// ---- reciprocal rank fusion ----
function rrf(rankById: Map<string, number>, k = 60): Map<string, number> {
  const out = new Map<string, number>();
  for (const [id, rank] of rankById) out.set(id, 1 / (k + rank));
  return out;
}

export async function retrieve(query: string): Promise<RetrievalResult> {
  const docs = await buildCorpus();
  const bm = bm25Rank(docs, query);
  const bmRankById = new Map<string, number>(bm.map((x, i) => [x.doc.id, i + 1]));

  const vec = await vectorRank(docs, query);
  if (!vec) {
    const top = bm.slice(0, TOP_K).map((x) => ({ doc: x.doc, score: x.score, bm25Rank: bmRankById.get(x.doc.id)!, vecRank: null }));
    return { mode: "lexical", docs: top };
  }

  const vecRankById = new Map<string, number>(vec.map((x, i) => [x.doc.id, i + 1]));
  const bmFused = rrf(bmRankById);
  const vecFused = rrf(vecRankById);
  const fused = docs
    .map((doc) => ({ doc, score: (bmFused.get(doc.id) ?? 0) + (vecFused.get(doc.id) ?? 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)
    .map((x) => ({ doc: x.doc, score: x.score, bm25Rank: bmRankById.get(x.doc.id)!, vecRank: vecRankById.get(x.doc.id) ?? null }));
  return { mode: "hybrid", docs: fused };
}

export function ragMode(): "lexical" | "hybrid" {
  return embedConfigured() ? "hybrid" : "lexical";
}
