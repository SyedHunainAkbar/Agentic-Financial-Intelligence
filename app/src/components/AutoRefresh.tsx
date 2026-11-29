"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Revalidates the current server component every `intervalMs` while any
// workflow job is QUEUED or DISPATCHED, so a freshly queued proposal or batch
// surfaces without a manual reload. Stops polling once the queue is idle.
export function AutoRefresh({ intervalMs = 10_000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const data = await fetch("/api/orchestration", { cache: "no-store" }).then((r) => r.json());
        const active = (data?.jobs ?? []).some((j: any) => j.status === "QUEUED" || j.status === "DISPATCHED");
        if (active && alive) router.refresh();
      } catch {
        /* ignore transient fetch errors */
      }
    };
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [router, intervalMs]);
  return null;
}
