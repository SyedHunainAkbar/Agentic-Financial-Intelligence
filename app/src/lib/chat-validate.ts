// Pure answer validation for Evidence Chat and the agent: citation validation
// and numeric fidelity. No server-only imports so it unit-tests with tsx.

export type ValidatablePack = { items: { id: string; numbers: number[] }[]; byId: Record<string, unknown> };

export function numbersIn(s: string): number[] {
  const out: number[] = [];
  for (const m of s.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Math.abs(Number(m[0])));
  return out;
}

function hasApprox(set: Set<number>, n: number): boolean {
  for (const v of set) if (Math.abs(v - n) < 0.05) return true;
  return false;
}

// Drop cited IDs not in the pack; record whether every number in the answer is
// supported by some pack item (numeric fidelity).
export function validate(answer: string, citations: string[], pack: ValidatablePack) {
  const valid = citations.filter((c) => pack.byId[c] !== undefined);
  const packNumbers = new Set<number>();
  for (const it of pack.items) for (const n of it.numbers) packNumbers.add(n);
  // Allow small structural integers the templates use (bullet counts, etc.)
  // and the published method constant: the sufficiency rule of 20 recommendations.
  const ignore = new Set([0, 1, 2, 3, 20]);
  const answerNumbers = (answer.match(/-?\d+(?:\.\d+)?/g) ?? []).map((s) => Math.abs(Number(s)));
  const unsupported = answerNumbers.filter((n) => !ignore.has(n) && !packNumbers.has(n) && !hasApprox(packNumbers, n));
  return { citations: valid, numeric_check: unsupported.length === 0, unsupported: [...new Set(unsupported)] };
}
