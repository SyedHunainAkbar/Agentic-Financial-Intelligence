import "server-only";
import { getIntegrity } from "./queries";
import { PRIMARY_EXPERIMENT } from "./db";
import type { FooterMeta } from "@/components/shell/FooterBar";

// Footer status bar metadata. Reads the primary experiment integrity row for
// model and experiment id; degrades gracefully if the database is unreachable.
// Shared "data as of" timestamp (UTC, minute precision) for header and footer.
export function dataAsOfNow(): string {
  return new Date().toISOString().slice(0, 16).replace("T", " ") + "Z";
}

export async function getFooterMeta(): Promise<FooterMeta> {
  const region = process.env.AFI_REGION ?? "us-west-2";
  const dataAsOf = dataAsOfNow();
  try {
    const integ = await getIntegrity();
    return {
      dataAsOf,
      experimentId: PRIMARY_EXPERIMENT,
      model: integ?.model ?? null,
      region,
    };
  } catch {
    return { dataAsOf, experimentId: PRIMARY_EXPERIMENT, model: null, region };
  }
}
