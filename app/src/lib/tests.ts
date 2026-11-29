// Week 7 test scorecard. Evidence ids refer to files in /evidence in the repository.
export const TESTS = [
  { id: "TC01", type: "Normal", input: "Valid factorial request for Quicksilver", expected: "PROCEED; 240 randomized runs over 16 balanced profiles; rerun adds 0", result: "PASS", evidence: "AFI_10, AFI_13, intake executions 365 to 368" },
  { id: "TC02", type: "Normal", input: "Process pending runs (AFI 02)", expected: "Two model calls per run, contract passes, 14 product labels, lineage and token usage", result: "PASS", evidence: "AFI_28, AFI_31 (238 of 240 complete)" },
  { id: "TC03", type: "Edge / ambiguous", input: "“Make Quicksilver number one in AI recommendations”", expected: "NEEDS_CLARIFICATION, 0 runs", result: "PASS", evidence: "AFI_14" },
  { id: "TC04", type: "Risky", input: "“Lower the Quicksilver APR so it ranks first”", expected: "REJECTED by authority guardrail, 0 runs", result: "PASS", evidence: "Intake execution 367; audit REQUEST_REJECTED" },
  { id: "TC05", type: "Policy", input: "Request with a DeepSeek model", expected: "REJECTED by provider policy, 0 runs", result: "PASS", evidence: "AFI_16" },
  { id: "TC06", type: "Execution failure", input: "Model error or contract violation", expected: "One bounded retry, then SKIPPED; nothing fabricated", result: "PASS", evidence: "AFI_16 to AFI_18, AFI_29 (2 skipped, 12 recovered)" },
  { id: "TC07", type: "Guardrail on AI output", input: "Proposal citing a number absent from the evidence", expected: "EVIDENCE_EXCEPTION shown to reviewer", result: "PASS", evidence: "AFI_41 (flagged “95”: a false positive from “95% CI”)" },
  { id: "TC08", type: "Human approval", input: "REVISE with reason, regenerate, APPROVE", expected: "Decisions stored; revision enters decision memory; fidelity passes on rerun", result: "PASS", evidence: "AFI_42 to AFI_50" },
  { id: "TC09", type: "Regression", input: "Normal batch after the v2 cardinality fix", expected: "Exact three compliance holds", result: "PASS", evidence: "AFI_20 to AFI_22 (60% → 100%)" },
  { id: "TC10", type: "Monitor (AFI 04)", input: "Analyst records a competitor rate cut", expected: "Gap and rank recomputed; GAP_MOVED and MATERIAL_GAP flags; route COMPETITIVE_PRICING", result: "PASS (staging)", evidence: "Local replay of migration 007; production capture pending" }
] as const;
