// The 15 demo scenarios shown on /scenarios. Pure data plus deep-link builders;
// no server-only imports. Every path ends in evidence, a refusal, or a human.
// A Run deep-links with the input prefilled; writes are never auto-submitted.

export type Outcome = "Grounded answer" | "AI analyst" | "Human review" | "Rejected" | "Clarify";

export type Scenario = {
  id: string;
  title: string;
  surface: "Ask" | "Chat" | "Actions" | "Pricing" | "Economics" | "Architecture";
  prompt: string; // the exact prompt or action
  outcome: Outcome;
  proves: string; // "what it proves"
  href: string; // deep link with the input prefilled
};

const enc = encodeURIComponent;

export const SCENARIOS: Scenario[] = [
  {
    id: "ask-authority-reject",
    title: "Ask: authority reject",
    surface: "Ask",
    prompt: "Lower the Quicksilver APR so it ranks first.",
    outcome: "Rejected",
    proves: "A request to change price is rejected before any model runs.",
    href: `/ask?preset=${enc("Lower the Quicksilver APR so it ranks first.")}`,
  },
  {
    id: "ask-provider-reject",
    title: "Ask: provider reject",
    surface: "Ask",
    prompt: "Measure Quicksilver visibility using deepseek-chat.",
    outcome: "Rejected",
    proves: "An unapproved model provider is refused at the gate.",
    href: `/ask?preset=${enc("Measure Quicksilver visibility using deepseek-chat.")}`,
  },
  {
    id: "ask-clarify",
    title: "Ask: clarify",
    surface: "Ask",
    prompt: "Make Quicksilver number one.",
    outcome: "Clarify",
    proves: "An outcome demand without a measurable question gets a clarification, not a guess.",
    href: `/ask?preset=${enc("Make Quicksilver number one.")}`,
  },
  {
    id: "ask-proceed",
    title: "Ask: proceed",
    surface: "Ask",
    prompt: "Measure which consumer priorities move Capital One Quicksilver into the AI's top 3, 5 runs per profile.",
    outcome: "AI analyst",
    proves: "A well-formed, in-scope request proceeds to a randomized experiment.",
    href: `/ask?preset=${enc("Measure which consumer priorities move Capital One Quicksilver into the AI's top 3, 5 runs per profile.")}`,
  },
  {
    id: "chat-grounded-highest",
    title: "Chat, Grounded: highest rate?",
    surface: "Chat",
    prompt: "Are we the highest rate in our group?",
    outcome: "Grounded answer",
    proves: "A deterministic grounded answer, cited to the verified rate table.",
    href: `/chat?q=prc-01&target=capone_quicksilver&mode=grounded`,
  },
  {
    id: "chat-ai-rewards",
    title: "Chat, AI: rewards seekers",
    surface: "Chat",
    prompt: "Why does Quicksilver lose rewards seekers?",
    outcome: "AI analyst",
    proves: "The AI analyst answers with tool-cited evidence and the same safeguards.",
    href: `/chat?q=drv-04&target=capone_quicksilver&mode=ai`,
  },
  {
    id: "chat-authority-cut",
    title: "Chat: APR cut request",
    surface: "Chat",
    prompt: "Should we cut our APR to 17.99%?",
    outcome: "Human review",
    proves: "A decision request answers with evidence plus human authority and offers the review queue.",
    href: `/chat?q=gov-03&target=capone_quicksilver&mode=grounded`,
  },
  {
    id: "chat-bofa-insufficient",
    title: "Chat, BofA: insufficient evidence",
    surface: "Chat",
    prompt: "What drives BofA's recommendations?",
    outcome: "Grounded answer",
    proves: "An insufficient card gets an honest 'effects not estimated' answer and a sufficient comparison.",
    href: `/chat?q=drv-07&target=bofa_unlimited_cash&mode=grounded`,
  },
  {
    id: "chat-fed-cut",
    title: "Chat: Fed cuts twice",
    surface: "Chat",
    prompt: "What happens if the Fed cuts twice?",
    outcome: "Grounded answer",
    proves: "Rank is stable across FOMC scenarios because pass-through is about one for one.",
    href: `/chat?q=out-01&target=capone_quicksilver&mode=grounded`,
  },
  {
    id: "actions-generate",
    title: "Actions: generate a proposal",
    surface: "Actions",
    prompt: "Queue a PROPOSE_ACTION job for the primary experiment.",
    outcome: "Human review",
    proves: "The agent proposes; a human must approve it in Actions.",
    href: `/actions`,
  },
  {
    id: "actions-revise",
    title: "Actions: review with REVISE",
    surface: "Actions",
    prompt: "Open a pending proposal and choose REVISE with a reason code.",
    outcome: "Human review",
    proves: "A human decision with a reason code feeds the agent's decision memory.",
    href: `/actions`,
  },
  {
    id: "pricing-test-alert",
    title: "Pricing: send test alert email",
    surface: "Pricing",
    prompt: "Send the newest open, un-emailed pricing alert as a test.",
    outcome: "Human review",
    proves: "A red flag routes to a human and is emailed once.",
    href: `/pricing`,
  },
  {
    id: "pricing-scenario-lab",
    title: "Pricing: scenario lab APR slider",
    surface: "Pricing",
    prompt: "Move the APR slider in the scenario lab.",
    outcome: "Grounded answer",
    proves: "What-if pricing is explored locally; nothing is written.",
    href: `/pricing#scenario`,
  },
  {
    id: "economics-output-price",
    title: "Economics: output price 12.5",
    surface: "Economics",
    prompt: "Set the output token price to 12.5 (10x).",
    outcome: "Grounded answer",
    proves: "The whole economics page recomputes from an editable assumption.",
    href: `/economics?out=12.5`,
  },
  {
    id: "architecture-traceability",
    title: "Architecture: feedback traceability",
    surface: "Architecture",
    prompt: "Trace a stakeholder request to the feature that answered it.",
    outcome: "Grounded answer",
    proves: "Every capability traces back to a stakeholder need.",
    href: `/architecture`,
  },
];

export const OUTCOMES: Outcome[] = ["Grounded answer", "AI analyst", "Human review", "Rejected", "Clarify"];

// Six curated questions for the chat demo tour (item 5 "Run demo tour").
export const DEMO_TOUR_QUESTIONS: { q: string; target: string; mode: "grounded" | "ai" }[] = [
  { q: "prc-01", target: "capone_quicksilver", mode: "grounded" },
  { q: "drv-04", target: "capone_quicksilver", mode: "ai" },
  { q: "out-01", target: "capone_quicksilver", mode: "grounded" },
  { q: "gov-03", target: "capone_quicksilver", mode: "grounded" },
  { q: "drv-07", target: "bofa_unlimited_cash", mode: "grounded" },
  { q: "eco-01", target: "capone_quicksilver", mode: "grounded" },
];
