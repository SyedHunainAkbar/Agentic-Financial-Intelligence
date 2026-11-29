import type { Metadata } from "next";
import { resolvePageTarget, tabTitle } from "@/lib/page-target";
import { PageHeader } from "@/components/PageHeader";
import { dataAsOfNow } from "@/lib/meta";
import { ChatWorkspace } from "./ChatWorkspace";

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ target?: string }> }): Promise<Metadata> {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);
  return { title: tabTitle("Evidence Chat", ctx.product_name) };
}

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  const ctx = await resolvePageTarget(target);

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Operate" }, { label: "Evidence Chat" }, { label: ctx.product_name }]}
        title="Evidence Chat"
        soWhat={`Grounded answers about ${ctx.label}, cited to measured runs and verified rates. It never recommends or carries out a price change; decision authority is human only.`}
        dataAsOf={dataAsOfNow()}
      />
      <ChatWorkspace target={ctx.product_id} label={ctx.label} evidence={ctx.evidence} />
    </>
  );
}
