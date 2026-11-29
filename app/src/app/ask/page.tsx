import type { Metadata } from "next";
import AskConsole from "@/components/AskConsole";
import { PageHeader } from "@/components/PageHeader";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AFI · Ask AFI" };

export default function AskPage() {
  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Operate" }, { label: "Ask AFI" }]}
        title="Ask a question. The workflow decides whether it may run."
        soWhat="A deterministic gate checks authority, provider policy, scope and ambiguity before any model is called. Valid questions become randomized experiments; requests to act, or to guarantee an outcome, are stopped with zero runs spent."
      />
      <AskConsole />
    </>
  );
}
