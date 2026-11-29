import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { ScenarioGrid } from "./ScenarioGrid";

export const dynamic = "force-static";
export const metadata: Metadata = { title: "AFI · Scenarios" };

export default function ScenariosPage() {
  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Operate" }, { label: "Scenarios" }]}
        title="Scenarios"
        soWhat="Every path ends in evidence, a refusal, or a human. Run any scenario to see the system behave. No write is ever auto-submitted."
      />
      <div data-tour="scenarios">
        <ScenarioGrid />
      </div>
    </>
  );
}
