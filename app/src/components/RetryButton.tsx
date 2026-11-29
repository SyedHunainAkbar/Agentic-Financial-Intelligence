"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Re-runs the server component (router.refresh) so a transient database blip
// recovers in place, without a full-page reload.
export function RetryButton({ label = "Retry" }: { label?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [spinning, setSpinning] = useState(false);

  function retry() {
    setSpinning(true);
    startTransition(() => router.refresh());
    setTimeout(() => setSpinning(false), 800);
  }

  return (
    <Button variant="outline" size="sm" className="mt-1 gap-1.5" onClick={retry} disabled={pending}>
      <RefreshCw className={cn("size-3.5", (pending || spinning) && "animate-spin")} />
      {pending || spinning ? "Reconnecting…" : label}
    </Button>
  );
}
