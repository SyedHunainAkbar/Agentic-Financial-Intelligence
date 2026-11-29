import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Evidence Chat now lives at /chat; preserve the selected target on redirect.
export default async function EvidenceRedirect({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  redirect(target ? `/chat?target=${encodeURIComponent(target)}` : "/chat");
}
