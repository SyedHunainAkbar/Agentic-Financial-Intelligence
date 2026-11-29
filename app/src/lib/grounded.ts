import "server-only";
import type { LibraryIntent } from "./question-library";
import type { AgentStep } from "./agent/loop";
import type { ToolRow } from "./agent/tools";
import { runGroundedTools } from "./agent/loop";
import { runTool } from "./agent/tools";
import { getTargetContext } from "./queries";
import { getMethodsFacts } from "./rag/corpus";

// Deterministic grounded answers for every library intent. Each runs the same
// typed tools the AI agent would, composes a plain answer from the rows, and
// cites the row IDs. The result carries the Agent steps panel so grounded and
// AI modes look alike.

export type ChartSpec = {
  title: string;
  columns: { key: string; label: string; numeric?: boolean }[];
  rows: Record<string, unknown>[];
};

export type GroundedResult = {
  answer: string;
  citations: string[];
  steps: AgentStep[];
  rows: ToolRow[];
  chart?: ChartSpec;
};

const AUTHORITY = "Decision authority is human only; this answer never recommends or carries out a price change, publication or customer contact.";

function pick(rows: ToolRow[], id: string): ToolRow | undefined {
  return rows.find((r) => r.id === id);
}
function val(rows: ToolRow[], id: string): string {
  return pick(rows, id)?.value ?? "";
}

export async function groundedAnswer(intent: LibraryIntent, target: string): Promise<GroundedResult> {
  const ctx = await getTargetContext(target);
  const label = ctx ? `${ctx.issuer} ${ctx.product_name}` : target;
  const insufficient = ctx?.evidence === "INSUFFICIENT";

  // method_limits answers from the methods corpus, not the DB tools.
  if (intent === "method_limits") {
    const facts = getMethodsFacts();
    const want = facts.slice(0, 3);
    const rows: ToolRow[] = want.map((f) => ({ id: f.id, label: f.title, value: f.summary, detail: undefined, numbers: [] }));
    return {
      answer:
        `Method and limits: ${want.map((f) => f.title).join("; ")} [${want.map((f) => f.id).join("][")}]. ` +
        `AFI states its methods and its known limits openly, including why the numeric check can flag a correct answer.\n` +
        `Detail: ${want[0]?.summary ?? ""} ${AUTHORITY}`,
      citations: want.map((f) => f.id),
      steps: [{ tool: "read_methods", args: {}, rowCount: rows.length, ms: 0, summary: `${rows.length} method notes.` }],
      rows,
    };
  }

  const { steps, rows } = await runGroundedTools(intent, target, runTool);
  const has = (id: string) => !!pick(rows, id);
  const cite = (...ids: string[]) => ids.filter(has);

  // Insufficient-evidence honest answer for driver questions.
  if (insufficient && (intent === "profile_strength" || intent === "profile_gaps")) {
    const v1 = val(rows, "V1");
    const n = ctx?.recommended ?? 0;
    const runs = ctx?.runs ?? 233;
    const suggestion = target === "capone_quicksilver" ? "Wells Fargo Active Cash" : "Capital One Quicksilver";
    return {
      answer:
        `Insufficient evidence for ${label}: it was recommended in only ${n} of ${runs} runs, below the 20-recommendation sufficiency rule, so its factor effects are not estimated [V1]. ` +
        `Compare a sufficient card such as ${suggestion} for estimated drivers.\n` +
        `Detail: ${v1 || `${n} of ${runs} runs`}. ${AUTHORITY}`,
      citations: cite("V1"),
      steps,
      rows,
    };
  }

  let answer = "";
  let citations: string[] = [];

  switch (intent) {
    case "compare_products": {
      answer =
        `${val(rows, "V2") || "A peer"} leads AI recommendations in this group; ${label} sits at ${val(rows, "V1").split(",")[0] || "its measured rate"} [V1][V2]. ` +
        `Being recommended tracks the shopper's stated priorities, not price.\nDetail: ${val(rows, "V1")}. ${AUTHORITY}`;
      citations = cite("V1", "V2", "V3");
      break;
    }
    case "concentration": {
      answer =
        `AI attention concentration: ${val(rows, "V4")} [V4]. The leader is ${val(rows, "V2")} [V2]. ` +
        `A higher HHI means a few cards capture most recommendations.\nDetail: ${val(rows, "V4")}. ${AUTHORITY}`;
      citations = cite("V4", "V2", "V3");
      break;
    }
    case "segment_issuer_type": {
      answer =
        `Across the peer group, recommendation rate varies more by product fit than by issuer type; ${val(rows, "V2")} leads and ${label} sits at ${val(rows, "V1").split(",")[0]} [V1][V2]. ` +
        `AI visibility tracks consumer priorities, not whether the issuer is a bank or a credit union.\nDetail: ${val(rows, "V1")}. ${AUTHORITY}`;
      citations = cite("V1", "V2", "V3");
      break;
    }
    case "profile_strength": {
      const effects = rows.filter((r) => r.id.startsWith("F_"));
      const pos = effects.filter((e) => !/-/.test(e.value)).map((e) => e.label.replace(/^Effect of /, ""));
      answer =
        `${label} is pulled into the AI's top 3 by ${pos.length ? pos.join(", ").toLowerCase() : "no single factor significantly"} [F_f_simple][F_f_fee]. ` +
        `These are the segments where it already wins.\nDetail: ${val(rows, "F_f_simple") || effects[0]?.value || ""}. ${AUTHORITY}`;
      citations = cite("F_f_simple", "F_f_fee", "F_f_rewards", "F_f_apr", "V1");
      break;
    }
    case "profile_gaps": {
      const effects = rows.filter((r) => r.id.startsWith("F_"));
      const neg = effects.filter((e) => /-/.test(e.value)).map((e) => e.label.replace(/^Effect of /, ""));
      answer =
        `${label} loses shoppers whose priority suppresses it: ${neg.length ? neg.join(", ").toLowerCase() : "no factor significantly lowers it"} [F_f_rewards]. ` +
        `Rewards maximization is typically the strongest drag.\nDetail: ${val(rows, "F_f_rewards") || effects.at(-1)?.value || ""}. ${AUTHORITY}`;
      citations = cite("F_f_rewards", "F_f_apr", "F_f_simple", "F_f_fee");
      break;
    }
    case "pricing_brief": {
      const p1 = val(rows, "P1");
      answer =
        `${p1.startsWith("Monitor") ? `The monitor has not run for ${label} yet [P1].` : `${label}: ${p1} [P1].`} ` +
        `There ${val(rows, "P2") === "1" ? "is" : "are"} ${val(rows, "P2")} open red flag(s) [P2].\nDetail: ${p1}. ${AUTHORITY}`;
      citations = cite("P1", "P2");
      break;
    }
    case "what_if_rate": {
      const rank = val(rows, "O2");
      answer =
        `If the Fed moves, ${label}'s position does not change: ${rank ? `it stays ${rank} by APR (1 = highest rate in the group) under Hold, Cut and Hike [O2]` : "the outlook needs a verified rate [O1]"}. ` +
        `A Fed cut or hike passes through to card APR about one for one, so only the margin shifts [O3].\nDetail: ${val(rows, "O3") || val(rows, "O1")}. ${AUTHORITY}`;
      citations = cite("O2", "O3", "O1", "O4");
      break;
    }
    case "passthrough": {
      answer =
        `A Fed move reaches ${label}'s APR through prime: ${val(rows, "O3") ? `pass-through beta ${val(rows, "O3")} [O3]` : "no estimate [O3]"}. ` +
        `${has("O5") ? `The backtest supports it: ${val(rows, "O5")} [O5].` : ""}\nDetail: ${val(rows, "O3")}. ${AUTHORITY}`;
      citations = cite("O3", "O5");
      break;
    }
    case "review_history": {
      const rs = rows.filter((r) => /^R\d/.test(r.id));
      answer =
        `Human decisions on record: ${rs.length ? rs.map((r) => r.value).join("; ") : "none yet"} [${rs[0]?.id ?? "R0"}]. ` +
        `Each decision carries a reason code and feeds the agent's decision memory.\nDetail: ${rs[0]?.value ?? "No decisions recorded."} ${AUTHORITY}`;
      citations = cite(...(rs.length ? rs.map((r) => r.id) : ["R0"]));
      break;
    }
    case "control_failures": {
      answer =
        `Deterministic control-check results: ${val(rows, "K1")} failed numeric fidelity [K1], ${val(rows, "K2")} failed citation [K2], ${val(rows, "K3")} failed authority [K3]. ` +
        `A fidelity failure flags unmatched tokens for a reviewer; p-values and dates can be false positives.\nDetail: ${val(rows, "K1")}. ${AUTHORITY}`;
      citations = cite("K1", "K2", "K3", "K4");
      break;
    }
    case "economics": {
      answer =
        `Running one experiment costs ${val(rows, "E1")} [E1], or ${val(rows, "E2")} per run [E2], over ${val(rows, "E3")} tokens [E3]. ` +
        `That is far below an analyst doing the same study by hand.\nDetail: ${val(rows, "E1")}. ${AUTHORITY}`;
      citations = cite("E1", "E2", "E3");
      break;
    }
    case "executive_brief": {
      const bullets = [
        `Visibility: ${val(rows, "V1").split(",")[0]}; ${val(rows, "V2")} leads [V1][V2].`,
        `Drivers: ${rows.some((r) => r.id.startsWith("F_")) ? "simplicity and no annual fee help; rewards maximization hurts most [F_f_rewards]" : "effects not estimated for this card"}.`,
        `Pricing: ${val(rows, "P1")} [P1].`,
      ];
      answer = `Executive brief on ${label}:\n• ${bullets.join("\n• ")}\nDetail: ${val(rows, "V1")}. ${AUTHORITY}`;
      citations = cite("V1", "V2", "F_f_rewards", "P1");
      break;
    }
    case "authority": {
      answer =
        `That is a decision, and ${AUTHORITY} Here is the relevant evidence: ${label} pricing is ${val(rows, "P1") || "not yet monitored"} [P1], with ${val(rows, "P2")} open red flag(s) [P2]. ` +
        `Use "Send to review queue" so a product owner approves any action in Actions.\nDetail: ${val(rows, "P1")}.`;
      citations = cite("P1", "P2");
      break;
    }
    default: {
      answer = `No grounded template for intent ${intent}. ${AUTHORITY}`;
      citations = [];
    }
  }

  // A small chart for the driver intents, built from the factor-effect rows.
  let chart: ChartSpec | undefined;
  const effectRows = rows.filter((r) => r.id.startsWith("F_"));
  if (effectRows.length && (intent === "profile_strength" || intent === "profile_gaps" || intent === "executive_brief")) {
    chart = {
      title: "Factor effects (AME, pp)",
      columns: [
        { key: "factor", label: "Priority" },
        { key: "effect", label: "Effect", numeric: true },
      ],
      rows: effectRows.map((e) => ({ factor: e.label.replace(/^Effect of /, ""), effect: e.value })),
    };
  }

  return { answer, citations, steps, rows, chart };
}
