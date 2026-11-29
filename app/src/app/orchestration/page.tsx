import type { Metadata } from "next";
import { getOrchestration } from "@/lib/queries";
import { safe } from "@/components/Setup";
import { ErrorState } from "@/components/States";
import { PageHeader } from "@/components/PageHeader";
import { dataAsOfNow } from "@/lib/meta";
import { OrchestrationClient } from "./OrchestrationClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AFI · Orchestration" };

export default async function OrchestrationPage() {
  const r = await safe(() => getOrchestration());
  if (r.error || !r.data) return <ErrorState message={r.error instanceof Error ? r.error.message : "Unknown error"} />;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Govern" }, { label: "Orchestration" }]}
        title="Workflow orchestration"
        soWhat="Four n8n workflows pull work from Postgres. The app never calls n8n directly, so nothing on the orchestrator is exposed to the internet."
        dataAsOf={dataAsOfNow()}
      />
      <OrchestrationClient initial={r.data} />
    </>
  );
}
