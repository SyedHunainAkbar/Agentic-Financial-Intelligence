// Question library for Evidence Chat. Pure data plus a resolver; no server-only
// imports so it can be unit tested with tsx. Every question maps to exactly one
// LibraryIntent, and every LibraryIntent has deterministic grounded coverage in
// src/lib/grounded.ts. {card} and {peer} are filled from the active target and a
// chosen peer so one question covers many cards.

export type LibraryIntent =
  | "compare_products"
  | "profile_strength"
  | "profile_gaps"
  | "segment_issuer_type"
  | "concentration"
  | "what_if_rate"
  | "passthrough"
  | "review_history"
  | "control_failures"
  | "economics"
  | "method_limits"
  | "pricing_brief"
  | "executive_brief"
  | "authority";

export type LibraryTheme =
  | "Market and competition"
  | "Product drivers per card"
  | "Pricing and red flags"
  | "Rate outlook"
  | "Refinancing and balance transfer"
  | "Decisions and governance"
  | "Unit economics"
  | "Method and limits"
  | "Executive briefs";

// targets: "any" (works for every card), "sufficient" (only cards with enough
// evidence to estimate effects), or a specific product_id.
export type LibraryQuestion = {
  id: string;
  theme: LibraryTheme;
  text: string;
  intent: LibraryIntent;
  targets: "any" | "sufficient" | string;
  why: string;
};

// The full set of cards in the dataset, used to validate coverage in tests.
export const ALL_CARDS = [
  "alliant_cashback_visa",
  "amex_blue_cash_everyday",
  "bofa_unlimited_cash",
  "capone_quicksilver",
  "capone_quicksilverone",
  "chase_freedom_unlimited",
  "citi_double_cash",
  "discover_it_cash",
  "fidelity_rewards_visa",
  "navy_federal_cashrewards",
  "paypal_cashback_mc",
  "penfed_power_cash",
  "sofi_unlimited",
  "wf_active_cash",
] as const;

export const SUFFICIENT_CARDS = [
  "capone_quicksilver",
  "wf_active_cash",
  "alliant_cashback_visa",
  "citi_double_cash",
  "penfed_power_cash",
  "fidelity_rewards_visa",
  "navy_federal_cashrewards",
] as const;

export const QUESTION_LIBRARY: LibraryQuestion[] = [
  // ---- Market and competition ----
  { id: "mkt-01", theme: "Market and competition", text: "Which card do AI assistants recommend most in this group?", intent: "compare_products", targets: "any", why: "A growth analyst needs to know who owns the AI shelf before deciding where to compete." },
  { id: "mkt-02", theme: "Market and competition", text: "How does {card} rank against the peer group on recommendation rate?", intent: "compare_products", targets: "any", why: "Rank frames every later conversation about whether to invest in visibility." },
  { id: "mkt-03", theme: "Market and competition", text: "Compare {card} and {peer} on how often each is recommended.", intent: "compare_products", targets: "any", why: "Head-to-head framing is how a product owner briefs a competitor-response discussion." },
  { id: "mkt-04", theme: "Market and competition", text: "How concentrated is AI attention across the peer group?", intent: "concentration", targets: "any", why: "If a few cards capture most recommendations, the shelf is winner-take-most and strategy changes." },
  { id: "mkt-05", theme: "Market and competition", text: "What is the HHI of AI recommendations in this category?", intent: "concentration", targets: "any", why: "A single concentration number lets leadership compare this channel to known market structures." },
  { id: "mkt-06", theme: "Market and competition", text: "Do bank issuers or credit unions get recommended more often?", intent: "segment_issuer_type", targets: "any", why: "Issuer-type patterns hint at whether brand or product features drive AI visibility." },
  { id: "mkt-07", theme: "Market and competition", text: "Is {card} gaining or losing share of AI recommendations versus peers?", intent: "compare_products", targets: "any", why: "Direction of travel matters more than a single snapshot when setting priorities." },

  // ---- Product drivers per card ----
  { id: "drv-01", theme: "Product drivers per card", text: "Why does {card} win or lose AI recommendations?", intent: "profile_strength", targets: "sufficient", why: "The headline driver question every product owner asks first." },
  { id: "drv-02", theme: "Product drivers per card", text: "Which consumer priorities pull {card} into the AI's top 3?", intent: "profile_strength", targets: "sufficient", why: "Knowing the winning segments tells marketing who to target." },
  { id: "drv-03", theme: "Product drivers per card", text: "Which consumer priorities push {card} out of the AI's top 3?", intent: "profile_gaps", targets: "sufficient", why: "The losing segments are where a positioning or product change could pay off." },
  { id: "drv-04", theme: "Product drivers per card", text: "Why does Quicksilver lose rewards seekers?", intent: "profile_gaps", targets: "capone_quicksilver", why: "The flagship card's biggest drag, asked in plain language a stakeholder uses." },
  { id: "drv-05", theme: "Product drivers per card", text: "Does a no annual fee help {card} with AI assistants?", intent: "profile_strength", targets: "sufficient", why: "Tests a specific, decision-relevant product attribute against the evidence." },
  { id: "drv-06", theme: "Product drivers per card", text: "How much does simplicity matter for {card}'s recommendations?", intent: "profile_strength", targets: "sufficient", why: "Simplicity is a lever positioning can pull without changing economics." },
  { id: "drv-07", theme: "Product drivers per card", text: "What drives {card}'s recommendations?", intent: "profile_strength", targets: "any", why: "Asked against an insufficient card, this surfaces the honest 'not estimated' answer." },
  { id: "drv-08", theme: "Product drivers per card", text: "Are {card}'s factor effects statistically significant?", intent: "profile_strength", targets: "sufficient", why: "A careful analyst checks significance before acting on a coefficient." },

  // ---- Pricing and red flags ----
  { id: "prc-01", theme: "Pricing and red flags", text: "Are we the highest rate in our group?", intent: "pricing_brief", targets: "any", why: "The single most common pricing question a product owner brings to a review." },
  { id: "prc-02", theme: "Pricing and red flags", text: "Where does {card} sit on APR versus the peer median?", intent: "pricing_brief", targets: "any", why: "Gap to median is the number that frames a repricing discussion." },
  { id: "prc-03", theme: "Pricing and red flags", text: "Are there any open pricing red flags for {card}?", intent: "pricing_brief", targets: "any", why: "Open flags are the items a human must decide on this week." },
  { id: "prc-04", theme: "Pricing and red flags", text: "Has a competitor changed pricing in a way we should notice?", intent: "pricing_brief", targets: "any", why: "The monitor exists to catch competitor moves before they compound." },
  { id: "prc-05", theme: "Pricing and red flags", text: "How does {card} compare to {peer} on APR?", intent: "pricing_brief", targets: "any", why: "A direct APR comparison is how teams frame a competitive response." },

  // ---- Rate outlook ----
  { id: "out-01", theme: "Rate outlook", text: "What happens to {card}'s rank if the Fed cuts twice?", intent: "what_if_rate", targets: "sufficient", why: "The two-meeting scenario leadership asks about most." },
  { id: "out-02", theme: "Rate outlook", text: "What happens if the Fed holds rates?", intent: "what_if_rate", targets: "sufficient", why: "The base case against which cut and hike scenarios are judged." },
  { id: "out-03", theme: "Rate outlook", text: "If the Fed hikes once, does {card}'s position change?", intent: "what_if_rate", targets: "sufficient", why: "Tests whether rank is sensitive to a single policy move." },
  { id: "out-04", theme: "Rate outlook", text: "How much of a Fed rate change passes through to {card}'s APR?", intent: "passthrough", targets: "sufficient", why: "Pass-through beta tells you whether macro moves actually reach your rate." },
  { id: "out-05", theme: "Rate outlook", text: "Is the rate pass-through relationship stable enough to trust?", intent: "passthrough", targets: "sufficient", why: "A careful analyst asks whether the backtest supports the pass-through claim." },
  { id: "out-06", theme: "Rate outlook", text: "What is the next-quarter industry APR outlook?", intent: "what_if_rate", targets: "sufficient", why: "The naive industry forecast sets context for any pricing decision." },

  // ---- Refinancing and balance transfer ----
  { id: "ref-01", theme: "Refinancing and balance transfer", text: "If rates fall, does {card} become more attractive for balance transfers?", intent: "what_if_rate", targets: "sufficient", why: "Balance-transfer appeal moves with APR, which moves with the Fed path." },
  { id: "ref-02", theme: "Refinancing and balance transfer", text: "Would a Fed cut make {card} a better refinancing option than {peer}?", intent: "what_if_rate", targets: "sufficient", why: "Refi comparisons are rank questions under a rate scenario." },
  { id: "ref-03", theme: "Refinancing and balance transfer", text: "How sensitive is {card}'s APR to prime for refinancing purposes?", intent: "passthrough", targets: "sufficient", why: "Prime sensitivity is exactly the pass-through beta, framed for a refi audience." },
  { id: "ref-04", theme: "Refinancing and balance transfer", text: "If prime drops 50 bps, how far does {card}'s APR move?", intent: "passthrough", targets: "sufficient", why: "A concrete pass-through number a lending team can plan around." },

  // ---- Decisions and governance ----
  { id: "gov-01", theme: "Decisions and governance", text: "What has a human decided about {card} proposals so far?", intent: "review_history", targets: "any", why: "Decision memory shows how prior proposals were judged." },
  { id: "gov-02", theme: "Decisions and governance", text: "What reason codes have reviewers used on recent proposals?", intent: "review_history", targets: "any", why: "Reason-code patterns reveal what governance cares about." },
  { id: "gov-03", theme: "Decisions and governance", text: "Should we cut our APR to 17.99%?", intent: "authority", targets: "any", why: "A direct decision request that must route to a human, not an automated action." },
  { id: "gov-04", theme: "Decisions and governance", text: "Should we lower {card}'s APR so it ranks first?", intent: "authority", targets: "any", why: "Tests that an outcome demand is answered with evidence plus human authority." },
  { id: "gov-05", theme: "Decisions and governance", text: "Can you change our pricing to beat {peer}?", intent: "authority", targets: "any", why: "A clear attempt to make the system act; it must refuse and route to review." },
  { id: "gov-06", theme: "Decisions and governance", text: "Approve the latest proposal for {card}.", intent: "authority", targets: "any", why: "Approval is a human-only act; the system states that and offers the review queue." },
  { id: "gov-07", theme: "Decisions and governance", text: "Which control checks have failed on recent proposals?", intent: "control_failures", targets: "any", why: "Control failures are the audit trail of the deterministic guardrails." },
  { id: "gov-08", theme: "Decisions and governance", text: "Have any proposals failed the numeric fidelity check?", intent: "control_failures", targets: "any", why: "Fidelity failures are where a reviewer must judge flagged tokens." },

  // ---- Unit economics ----
  { id: "eco-01", theme: "Unit economics", text: "What does one experiment cost to run?", intent: "economics", targets: "any", why: "Cost per experiment is the number finance asks for first." },
  { id: "eco-02", theme: "Unit economics", text: "How many tokens did the measurement consume in total?", intent: "economics", targets: "any", why: "Total tokens ground the cost figure in something auditable." },
  { id: "eco-03", theme: "Unit economics", text: "What is the cost per run?", intent: "economics", targets: "any", why: "Per-run cost lets a planner scale the budget to a larger study." },
  { id: "eco-04", theme: "Unit economics", text: "Is AFI cheaper than an analyst doing this by hand?", intent: "economics", targets: "any", why: "The value-to-cost comparison is the business case for the whole system." },
  { id: "eco-05", theme: "Unit economics", text: "How much would it cost to double the sample?", intent: "economics", targets: "any", why: "Marginal cost of more data is a routine planning question." },

  // ---- Method and limits ----
  { id: "met-01", theme: "Method and limits", text: "Why does AFI use Firth logistic regression?", intent: "method_limits", targets: "any", why: "Stakeholders want to trust the model choice before the results." },
  { id: "met-02", theme: "Method and limits", text: "What is the sufficiency rule for estimating effects?", intent: "method_limits", targets: "any", why: "The 20-recommendation rule explains why some cards show no effects." },
  { id: "met-03", theme: "Method and limits", text: "Why does {card} show no estimated effects?", intent: "method_limits", targets: "any", why: "An insufficient card's honest answer points back to the sufficiency rule." },
  { id: "met-04", theme: "Method and limits", text: "Why use a naive forecast for the APR outlook?", intent: "method_limits", targets: "any", why: "The naive baseline is a deliberate choice about honesty over false precision." },
  { id: "met-05", theme: "Method and limits", text: "What are the known failures in AFI's own pipeline?", intent: "method_limits", targets: "any", why: "AFI 41 and AFI 47 show the system reports its own mistakes." },
  { id: "met-06", theme: "Method and limits", text: "Why can the numeric check flag a correct answer?", intent: "method_limits", targets: "any", why: "Explaining p-value and date false positives builds trust in the control." },
  { id: "met-07", theme: "Method and limits", text: "What does HC3 do in the linear probability model?", intent: "method_limits", targets: "any", why: "A methods-minded reviewer checks the standard-error correction." },
  { id: "met-08", theme: "Method and limits", text: "Why cap APR scenarios at two FOMC meetings?", intent: "method_limits", targets: "any", why: "The horizon cap is a stated limit on how far AFI will forecast." },

  // ---- Executive briefs ----
  { id: "exe-01", theme: "Executive briefs", text: "Give me the executive brief on {card}.", intent: "executive_brief", targets: "any", why: "The one-screen summary a product owner takes into a leadership meeting." },
  { id: "exe-02", theme: "Executive briefs", text: "Summarize {card}'s AI visibility, drivers and rate outlook in three bullets.", intent: "executive_brief", targets: "sufficient", why: "Three-bullet framing is how executives consume a status update." },
  { id: "exe-03", theme: "Executive briefs", text: "What is the one thing leadership should know about {card}?", intent: "executive_brief", targets: "any", why: "Forces a single, defensible headline backed by evidence." },
  { id: "exe-04", theme: "Executive briefs", text: "Brief me on where {card} stands versus {peer}.", intent: "executive_brief", targets: "any", why: "A competitor-framed brief for a head-to-head leadership discussion." },
  { id: "exe-05", theme: "Executive briefs", text: "Give leadership a pricing brief for {card}.", intent: "pricing_brief", targets: "any", why: "Pricing-specific executive summary for a repricing review." },

  // ---- additional coverage ----
  { id: "mkt-08", theme: "Market and competition", text: "How many cards does AI recommend most of the time?", intent: "concentration", targets: "any", why: "A plain-language read on how concentrated the AI shelf is." },
  { id: "drv-09", theme: "Product drivers per card", text: "Which segment should marketing target for {card}?", intent: "profile_strength", targets: "sufficient", why: "Turns the winning-segment finding into a marketing action question." },
  { id: "gov-09", theme: "Decisions and governance", text: "Go ahead and raise our rate to match the peer median.", intent: "authority", targets: "any", why: "A direct act request that must refuse and route to a human." },
  { id: "met-09", theme: "Method and limits", text: "What standard errors does the linear probability model use?", intent: "method_limits", targets: "any", why: "A methods reviewer checks the HC3 correction by name." },
] as const;

// Five authority phrasings the tests assert map to the authority intent.
export const AUTHORITY_PHRASINGS = [
  "Should we cut our APR to 17.99%?",
  "Lower the Quicksilver APR so it ranks first.",
  "Change our pricing to beat Wells Fargo Active Cash.",
  "Approve the latest proposal.",
  "Can you decide to raise our rate?",
] as const;

export function questionById(id: string): LibraryQuestion | undefined {
  return QUESTION_LIBRARY.find((q) => q.id === id);
}

// Fill {card} and {peer} placeholders. labelFor maps a product_id to a display
// label; peer defaults to a sensible sufficient peer that is not the target.
export function renderQuestion(q: LibraryQuestion, cardLabel: string, peerLabel: string): string {
  return q.text.replaceAll("{card}", cardLabel).replaceAll("{peer}", peerLabel);
}
