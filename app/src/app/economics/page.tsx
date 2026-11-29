import type { Metadata } from "next";
import { getEconomics } from "@/lib/queries";
import { safe } from "@/components/Setup";
import { ErrorState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { dataAsOfNow } from "@/lib/meta";
import { EconomicsPanel } from "./EconomicsPanel";
import { AiUsageCard } from "./AiUsageCard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AFI · Unit economics" };

export default async function EconomicsPage() {
  const r = await safe(() => getEconomics());
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;
  const econ = r.data;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Govern" }, { label: "Unit economics" }]}
        title="What the system costs, and what it returns"
        soWhat="Token usage is measured from every completed run; the economic value is modeled from analyst time saved and decision quality. Change an assumption and the whole page recomputes."
        dataAsOf={dataAsOfNow()}
      />
      <EconomicsPanel econ={econ} />
      <AiUsageCard />
    </>
  );
}
