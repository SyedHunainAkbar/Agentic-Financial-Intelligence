import { NextResponse } from "next/server";
import { getRunTrace, getProposalTrace } from "@/lib/queries";
import { dbError } from "@/lib/guard";

export const dynamic = "force-dynamic";

// Read-only trace for one run or one proposal.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const run = url.searchParams.get("run");
  const proposal = url.searchParams.get("proposal");
  try {
    if (run) return NextResponse.json({ kind: "run", trace: await getRunTrace(run) });
    if (proposal) return NextResponse.json({ kind: "proposal", trace: await getProposalTrace(proposal) });
    return NextResponse.json({ error: "Pass ?run= or ?proposal=." }, { status: 400 });
  } catch (e) {
    return dbError(e);
  }
}
