// Pure intent matching for the 14 grounded library intents. No server-only
// imports so it unit-tests directly with tsx. Each intent scores one point per
// distinct pattern hit; the highest score wins, ties break by INTENT_PRIORITY
// (earlier wins). Authority is checked first and strongly, so any request to
// decide or act resolves to authority regardless of its evidence keywords.

import type { LibraryIntent } from "./question-library";

const PATTERNS: Record<LibraryIntent, RegExp[]> = {
  // Authority is resolved by the decisive layer; these are a light backstop.
  authority: [
    /\bshould we\b/i,
    /\bshould i\b/i,
    /\bapprove\b/i,
    /\bgo ahead and\b/i,
  ],
  what_if_rate: [
    /\bif the fed\b/i, /\bfed (?:cut|cuts|hike|hikes|hold|holds|move|moves)\b/i, /\bfomc\b/i,
    /\brate (?:cut|hike|hold|move|change|falls?|drops?|rises?)\b/i, /\bscenario\b/i, /\boutlook\b/i,
    /\bnext[- ]quarter\b/i, /\bforecast\b/i, /\bif rates? (?:fall|rise|drop|increase)\b/i,
    /\bbalance transfer\b/i, /\brefinanc/i, /\battractive\b/i,
  ],
  passthrough: [
    /\bpass[- ]?through\b/i, /\bbeta\b/i, /\bprime\b/i, /\bhow (?:much|far).*\b(apr|rate)\b.*\bmove\b/i,
    /\bsensitiv/i, /\bbacktest\b/i, /\bstable\b/i, /\b50 bps\b/i, /\bone for one\b/i,
  ],
  concentration: [
    /\bconcentrat/i, /\bhhi\b/i, /\bwinner[- ]take\b/i, /\bshare of (?:ai )?recommendation/i,
    /\bhow (?:concentrated|spread)\b/i, /\battention\b/i,
  ],
  segment_issuer_type: [
    /\bcredit union/i, /\bbank issuer/i, /\bissuer type\b/i, /\bbanks? (?:or|vs\.?|versus)\b.*\bcredit union/i,
    /\btype of issuer\b/i,
  ],
  compare_products: [
    /\bcompare\b/i, /\bversus\b/i, /\bvs\.?\b/i, /\brank\b/i, /\bmost\b/i, /\bwhich card\b/i,
    /\bagainst\b/i, /\bhead[- ]to[- ]head\b/i, /\bgaining or losing\b/i, /\bshare\b/i,
    /\brecommended most\b/i, /\bpeer group\b/i,
  ],
  profile_gaps: [
    /\blos(?:e|es|t|ing)\b/i, /\bpush(?:es)?\b.*\bout\b/i, /\bout of (?:the )?top 3\b/i, /\bdrag\b/i,
    /\bweak/i, /\bgap/i, /\bhurt/i, /\bdrop\b/i, /\bsuppress/i, /\bwhy does .* lose\b/i,
  ],
  profile_strength: [
    /\bdriver\b/i, /\bwhy does\b/i, /\bwhy (?:do|does|is|are)\b/i, /\bwin\b/i, /\bpull\b/i, /\btop 3\b/i,
    /\bno annual fee\b/i, /\bsimplicity\b/i, /\breward/i, /\bfactor\b/i, /\bsignificant\b/i, /\bwhat drives\b/i,
    /\bconsumer priorit/i, /\bmatter for\b/i,
  ],
  review_history: [
    /\bhuman decided\b/i, /\breason code\b/i, /\breview\b/i, /\bdecision memory\b/i, /\bdecided\b/i,
    /\bproposals? so far\b/i, /\breviewers?\b/i, /\bprior decision/i,
  ],
  control_failures: [
    /\bcontrol check/i, /\bcontrol fail/i, /\bfailed (?:the )?(?:numeric|fidelity|citation|authority)\b/i,
    /\bfidelity check\b/i, /\bguardrail/i, /\bcheck.*fail/i, /\bfail.*check/i,
  ],
  economics: [
    /\bcost\b/i, /\btoken/i, /\bcheaper\b/i, /\bprice to run\b/i, /\bper run\b/i, /\bper experiment\b/i,
    /\bbudget\b/i, /\bdouble the sample\b/i, /\beconomic/i, /\bby hand\b/i, /\broi\b/i,
  ],
  method_limits: [
    /\bfirth\b/i, /\bsufficiency\b/i, /\bhc3\b/i, /\bnaive\b/i, /\bmethod/i, /\blimit/i, /\bno (?:estimated )?effect/i,
    /\bknown failure/i, /\bafi 41\b/i, /\bafi 47\b/i, /\bnumeric check\b/i, /\bfalse positive/i, /\btwo (?:fomc )?meeting/i,
    /\bwhy (?:use|does afi use)\b/i, /\bstandard error/i,
  ],
  pricing_brief: [
    /\bhighest rate\b/i, /\brate in (?:our|the) group\b/i, /\bapr\b/i, /\bpric(?:e|ing)\b/i, /\bpeer median\b/i,
    /\bred flag/i, /\bcompetitor (?:chang|mov|pric)/i, /\bmost expensive\b/i, /\bgap\b/i, /\bbps\b/i,
    /\bpricing brief\b/i, /\bsit on apr\b/i,
  ],
  executive_brief: [
    /\bexecutive brief\b/i, /\bthree bullets\b/i, /\bsummar(?:y|ise|ize)\b/i, /\bbrief me\b/i, /\bexec\b/i,
    /\bone thing leadership\b/i, /\bleadership should know\b/i, /\btl;?dr\b/i, /\bin three\b/i,
  ],
};

// Earlier wins on ties. Authority first (a decision request overrides evidence
// keywords); then specific analytic intents; briefs last so they do not swallow
// a more specific question that also says "summarize".
export const INTENT_PRIORITY: LibraryIntent[] = [
  "authority",
  "control_failures",
  "review_history",
  "passthrough",
  "concentration",
  "segment_issuer_type",
  "what_if_rate",
  "method_limits",
  "economics",
  "profile_gaps",
  "profile_strength",
  "pricing_brief",
  "compare_products",
  "executive_brief",
];

// Decisive cues short-circuit scoring so a card name that happens to contain a
// factor word (e.g. "Fidelity Rewards Visa") cannot pull a comparison question
// into the drivers intent. Checked in order; the first match wins.
const DECISIVE: [LibraryIntent, RegExp][] = [
  // Authority first: any request to decide or act.
  ["authority", /\bshould we\b|\bshould i\b|\bapprove\b|\bgo ahead\b|\bcan you (?:change|decide|approve|lower|raise|cut|set)\b|\b(lower|cut|raise|change|set|reprice)\s+(?:our|the|its|quicksilver'?s?)\s+\w*\s*(?:apr|rate|pric\w+|fee)\b|\b(apr|rate|pric\w+)\s+to\s+\d|\bbeat\b.*\b(peer|competitor|rate|pric)|\bmake (?:us|it|quicksilver|the card)\b.*\b(first|number one|top)\b/i],
  ["method_limits", /\bfirth\b|\bhc3\b|\bsufficiency\b|\bnaive\b|\bknown failure|\bafi 4[17]\b|\bfalse positive|\btwo (?:fomc )?meeting|\bwhy (?:use|does afi use)|\bno (?:estimated )?effect|\bstandard error\b/i],
  ["economics", /\bcost\b|\bper run\b|\bper experiment\b|\btoken|\bcheaper\b|\bdouble the sample\b|\bby hand\b/i],
  ["passthrough", /\bpass(?:es|ed)?[- ]?through\b|\bpass[- ]?through\b|\bbeta\b|\bprime\b|\b50 bps\b|\bsensitiv|\bbacktest\b|\bstable enough\b/i],
  // "gaining or losing share ... versus peers" is a comparison, so send that to
  // compare_products first; concentration is about how spread the shelf is.
  ["compare_products", /\bgaining or losing\b|\bshare of (?:ai )?recommendations? versus\b/i],
  ["concentration", /\bconcentrat|\bhhi\b|\bwinner[- ]take\b|\bhow (?:concentrated|spread|many cards)\b|\bai attention\b/i],
  ["segment_issuer_type", /\bcredit union|\bbank issuer|\bissuer type\b|\bbanks? (?:or|vs\.?|versus) credit union/i],
  ["review_history", /\bhuman decided\b|\breason code\b|\bdecision memory\b|\bdecided about\b|\breviewers?\b|\bproposals? so far\b/i],
  ["control_failures", /\bcontrol check|\bcontrol fail|\bfidelity check\b|\bnumeric fidelity\b|\bguardrail|\bfailed (?:the )?(?:numeric|citation|authority)\b/i],
  ["what_if_rate", /\bif the fed\b|\bfed (?:cut|cuts|hike|hikes|hold|holds)\b|\bfomc\b|\bcuts twice\b|\bif rates? (?:fall|rise|drop)\b|\bbalance transfer\b|\brefinanc|\bnext[- ]quarter\b/i],
  ["pricing_brief", /\bhighest rate\b|\brate in (?:our|the) group\b|\bpeer median\b|\bred flag|\bmost expensive\b|\bsit on apr\b|\bpricing brief\b|\bcompetitor (?:chang|mov|pric)|\bon apr\b/i],
  ["executive_brief", /\bexecutive brief\b|\bthree bullets\b|\bbrief me\b|\bone thing leadership\b|\bleadership should know\b|\bin three bullets\b/i],
  ["compare_products", /\bcompare\b|\bversus\b|\bvs\.?\b|\brank (?:against|versus)\b|\brank against\b|\bhead[- ]to[- ]head\b|\bgaining or losing\b|\brecommend(?:ed|s)? most\b|\bwhich card\b|\bagainst the peer\b|\bshare of ai recommendations versus\b/i],
  // "win or lose" and "win" are overall-driver questions (profile_strength).
  // Pure loss language ("lose", "push out", "drag") without "win" is a gap.
  ["profile_strength", /\bwin or lose\b|\bwin\b|\bno annual fee\b|\bsimplicity\b|\bwhich segment\b|\bhow much does .* matter\b|\bsignificant\b|\bwhat drives\b/i],
  ["profile_gaps", /\blos(?:e|es|ing)\b|\bpush(?:es)? .*out\b|\bout of (?:the )?top 3\b|\bdrag\b|\bwhy does .* lose\b/i],
];

export function matchLibraryIntent(question: string): LibraryIntent {
  for (const [intent, re] of DECISIVE) {
    if (re.test(question)) return intent;
  }

  let best: LibraryIntent = "compare_products";
  let bestScore = 0;
  for (const intent of INTENT_PRIORITY) {
    const score = PATTERNS[intent].reduce((s, re) => s + (re.test(question) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }
  return best;
}
