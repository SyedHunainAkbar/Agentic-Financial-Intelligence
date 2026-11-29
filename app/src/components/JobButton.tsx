"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { post } from "@/lib/client";
import { Button } from "@/components/ui/button";

export default function JobButton({
  type,
  experimentId,
  label,
  extra,
}: {
  type: string;
  experimentId?: string;
  label: string;
  extra?: Record<string, unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <Button
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await post("/api/jobs", { job_type: type, experiment_id: experimentId, ...extra });
        setBusy(false);
        if (r.ok) {
          toast.success("Job queued", {
            description: "Track it in Orchestration.",
            action: { label: "Orchestration →", onClick: () => (window.location.href = "/orchestration") },
          });
          router.refresh();
        } else {
          toast.error("Could not queue the job", { description: r.data.error ?? "Failed" });
        }
      }}
    >
      {busy ? "Queuing…" : label}
    </Button>
  );
}
