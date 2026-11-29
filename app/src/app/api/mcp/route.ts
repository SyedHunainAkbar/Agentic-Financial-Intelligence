import { NextResponse } from "next/server";
import { getEvidence, getIntegrity, getModelComparison, getPricing, getAprOutlook, cellFactors, DEFAULT_TARGET } from "@/lib/queries";
import { q, PRIMARY_EXPERIMENT } from "@/lib/db";

// Read-only Model Context Protocol endpoint (Streamable HTTP transport, stateless,
// JSON responses). Any MCP client (Claude Desktop via mcp-remote, Kiro, Cursor)
// can query the same governed evidence the Strategic Action Agent uses.
// It runs as the afi_mcp_readonly database role, which cannot write anything.

export const dynamic = "force-dynamic";
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LEVEL = { type: "string", enum: ["low", "high"] };

const TOOLS = [
  { name: "get_visibility_summary",
    description: "How often AI assistants recommend Capital One Quicksilver in the controlled 2^4 factorial experiment: runs, recommendation rate, rank distribution and dataset integrity.",
    inputSchema: { type: "object", properties: { experiment_id: { type: "string" } }, additionalProperties: false } },
  { name: "get_profile_rates",
    description: "Quicksilver recommendation rate with 95% Wilson intervals for each consumer priority profile. Optionally filter by any of the four factors.",
    inputSchema: { type: "object", properties: { apr_importance: LEVEL, simplicity: LEVEL, fee_sensitivity: LEVEL, rewards_maximization: LEVEL }, additionalProperties: false } },
  { name: "get_factor_effects",
    description: "Effect of each consumer priority on recommendation probability: Firth logistic odds ratios with intervals, average marginal effects, and the linear probability model in percentage points.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_pricing_position",
    description: "Today's competitive position of Quicksilver's minimum purchase APR within the flat rate cash back group: peer median, rank, gap in basis points, verified peer rates and open red flag alerts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_pending_actions",
    description: "Agent proposed actions awaiting human review, with deterministic control results. Proposals are never executed without human approval.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_apr_outlook",
    description: "APR outlook for a target product: current prime rate, the product's margin over prime, next-quarter industry APR forecast with its 80% band, pass-through beta, and the product's rank under HOLD, CUT_25 and HIKE_25 FOMC scenarios. Card APR = prime + margin; the forecast is of the industry average, not issuer decisions.",
    inputSchema: { type: "object", properties: { target: { type: "string", description: "Product id, e.g. capone_quicksilver" } }, additionalProperties: false } }
];

async function callTool(name: string, args: any) {
  switch (name) {
    case "get_visibility_summary": {
      const id = typeof args?.experiment_id === "string" ? args.experiment_id : PRIMARY_EXPERIMENT;
      const [ev, integ] = await Promise.all([getEvidence(DEFAULT_TARGET, id, "mcp"), getIntegrity(id, "mcp")]);
      return { experiment_id: id, target: "Capital One Quicksilver", overall: ev?.overall, integrity: integ, note: ev?.model_note };
    }
    case "get_profile_rates": {
      const ev = await getEvidence(DEFAULT_TARGET, PRIMARY_EXPERIMENT, "mcp");
      const want = { apr: args?.apr_importance, simplicity: args?.simplicity, fee: args?.fee_sensitivity, rewards: args?.rewards_maximization };
      const cells = (ev?.cells ?? []).map(c => ({ ...c, factors: cellFactors(Number(c.id.slice(1))) }))
        .filter(c => Object.entries(want).every(([k, v]) => !v || (c.factors as any)[k] === v));
      return { profiles: cells, note: ev?.model_note };
    }
    case "get_factor_effects":
      return { effects: await getModelComparison(DEFAULT_TARGET, PRIMARY_EXPERIMENT, "mcp"), primary_model: "Firth penalized logistic regression", robustness: "Linear probability model with HC3 robust errors" };
    case "get_pricing_position": {
      const p = await getPricing(DEFAULT_TARGET, "mcp");
      return { position: p.position, peers: p.peers.map(({ source_url, verified_by, ...x }: any) => x), open_alerts: p.alerts.filter((a: any) => a.status === "OPEN"), decision_authority: "HUMAN_ONLY" };
    }
    case "get_pending_actions": {
      const rows = await q<any>(`select action_id, finding, recommended_action, hypothesis, evidence_strength, route, status, control_checks, created_at
                                   from afi.proposed_actions where status = 'PENDING_REVIEW' order by created_at desc limit 10`, [], "mcp");
      return { pending: rows };
    }
    case "get_apr_outlook": {
      const target = typeof args?.target === "string" && args.target ? args.target : DEFAULT_TARGET;
      const o = await getAprOutlook(target, "mcp");
      if (!o.hasRate) return { target, has_verified_rate: false, note: "No verified rate for this product; the outlook needs one." };
      return {
        target,
        has_verified_rate: true,
        product: o.target,
        prime_now: o.primeNow,
        passthrough_beta: o.passthrough,
        next_quarter_industry_apr: o.nextQuarter,
        overall_rank: o.overallRank,
        rank_by_scenario_date: o.rankByScenarioDate,
        method: "Card APR = prime + margin. Scenarios capped at two FOMC moves. Forecast is of the industry average, not issuer decisions.",
      };
    }
    default: throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
  }
}

function authorized(req: Request) {
  const token = process.env.AFI_MCP_TOKEN;
  return !token || req.headers.get("authorization") === `Bearer ${token}`;
}

export async function GET() {
  return NextResponse.json({ error: "This MCP endpoint uses stateless Streamable HTTP; send JSON-RPC via POST." }, { status: 405, headers: { Allow: "POST" } });
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } }, { status: 401 });
  let msg: any;
  try { msg = await req.json(); } catch { return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 }); }
  if (Array.isArray(msg)) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batching is not supported" } }, { status: 400 });

  const { id, method, params } = msg ?? {};
  if (id === undefined || id === null) return new NextResponse(null, { status: 202 }); // notification

  const ok = (result: unknown) => NextResponse.json({ jsonrpc: "2.0", id, result });
  try {
    switch (method) {
      case "initialize": {
        const requested = params?.protocolVersion;
        return ok({
          protocolVersion: SUPPORTED.includes(requested) ? requested : SUPPORTED[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "afi-evidence", title: "AFI Governed Evidence (read only)", version: "1.0.0" },
          instructions: "Read-only access to the Agentic Financial Intelligence evidence base. Cite numbers exactly as returned; effects are causal only with respect to prompt wording for one model at one point in time."
        });
      }
      case "ping": return ok({});
      case "tools/list": return ok({ tools: TOOLS });
      case "tools/call": {
        const data = await callTool(params?.name, params?.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, isError: false });
      }
      default:
        return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (e: any) {
    if (e?.code === -32602) return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32602, message: e.message } });
    return ok({ content: [{ type: "text", text: `Tool error: ${e?.message ?? "unknown"}` }], isError: true });
  }
}
