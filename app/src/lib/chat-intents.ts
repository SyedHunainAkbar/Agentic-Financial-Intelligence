// Pure intent matching for Evidence Chat. No server-only imports, so it can be
// unit tested directly with node --test via tsx.

export type Intent = "visibility" | "drivers" | "pricing" | "outlook" | "next_test" | "executive";

// Each intent has keyword patterns; the question scores one point per distinct
// pattern it hits. The highest score wins; ties break by INTENT_PRIORITY
// (earlier beats later). Pricing position therefore beats rate outlook, and the
// bare word "rate" selects neither (it is not an outlook keyword, and pricing
// needs a position phrase like "highest" or "rate in our group").
const INTENT_PATTERNS: Record<Intent, RegExp[]> = {
  next_test: [/\btest next\b/i, /\bwhat should we test\b/i, /\bnext (experiment|step)\b/i, /\bexperiment next\b/i, /\bhypothesis\b/i, /\bwhat('?s| is) next\b/i, /\bwhat to test\b/i],
  executive: [/\bexecutive\b/i, /\bthree bullets\b/i, /\bsummar(y|ise|ize)\b/i, /\bexec\b/i, /\bboard\b/i, /\bin three\b/i, /\btl;?dr\b/i],
  pricing: [/\bhighest(?:\s+rate)?\b/i, /\brate in (?:our|the) group\b/i, /\bmost expensive\b/i, /\bapr\b/i, /\bapr vs\b/i, /\bpeer\b/i, /\bpric(e|ing)\b/i, /\bgap\b/i, /\bbps\b/i, /\bcheapest\b/i, /\bmedian\b/i, /\bexpensive\b/i],
  outlook: [/\bfed\b/i, /\bcut\b/i, /\bhike\b/i, /\bfomc\b/i, /\boutlook\b/i, /\bforecast\b/i, /\bprime\b/i, /\bmacro\b/i, /\brate (?:cut|hike|move|change)\b/i],
  drivers: [/\bdriver\b/i, /\bwhy\b/i, /\blos(e|t|es|ing)\b/i, /\bfactor\b/i, /\breward/i, /\bsimplicity\b/i, /\bannual fee\b/i, /\bpull\b/i, /\bpush\b/i, /\bdrop/i, /\bhurt/i, /\bsuppress/i],
  visibility: [/\bfavou?r\b/i, /\brecommend/i, /\bvisibility\b/i, /\bmost\b/i, /\bwhich card\b/i, /\btop 3\b/i, /\bwin/i, /\bslot/i],
};

// Tie-break priority: earlier wins. Pricing above outlook per the spec.
export const INTENT_PRIORITY: Intent[] = ["next_test", "executive", "pricing", "outlook", "drivers", "visibility"];

export function matchIntent(question: string): Intent {
  let best: Intent = "visibility";
  let bestScore = 0;
  for (const intent of INTENT_PRIORITY) {
    const score = INTENT_PATTERNS[intent].reduce((s, re) => s + (re.test(question) ? 1 : 0), 0);
    // Strictly greater, so the priority order breaks ties (first seen wins).
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }
  return best;
}
