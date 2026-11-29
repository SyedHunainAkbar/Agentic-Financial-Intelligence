import Link from "next/link";
import { Inbox, FlaskConical, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RetryButton } from "@/components/RetryButton";

// Shared empty / error / insufficient-evidence states, each with a next action.

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: React.ElementType;
  title: string;
  description?: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed p-8 text-center">
      <Icon className="size-5 text-muted-foreground" />
      <p className="text-sm font-medium">{title}</p>
      {description && <p className="max-w-md text-xs text-muted-foreground">{description}</p>}
      {action && (
        <Button asChild variant="outline" size="sm" className="mt-1">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      )}
    </div>
  );
}

// A transient database blip renders as a calm, inline "Reconnecting…" state
// with a Retry button rather than a full-page error. A genuine configuration
// problem (no connection string) shows the plain cause instead.
export function ErrorState({ message }: { message: string; retryHref?: string }) {
  const configured = !/not configured/i.test(message);
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border bg-muted/20 p-8 text-center">
      <PlugZap className="size-5 text-muted-foreground" />
      <p className="text-sm font-medium">{configured ? "Reconnecting to the data service" : "Data service not configured"}</p>
      <p className="max-w-md text-xs text-muted-foreground">
        {configured
          ? "The connection dropped momentarily. This usually clears on its own; retry to reload live data."
          : message}
      </p>
      {configured ? <RetryButton /> : (
        <Button asChild variant="outline" size="sm" className="mt-1">
          <Link href="/governance">View system health</Link>
        </Button>
      )}
    </div>
  );
}

// Shown in place of coefficients when a target has INSUFFICIENT evidence.
export function InsufficientEvidence({
  recommended,
  runs,
  product,
}: {
  recommended: number;
  runs: number;
  product: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed p-8 text-center">
      <FlaskConical className="size-5 text-warning" />
      <p className="text-sm font-medium">
        Insufficient evidence: {recommended} recommendations in {runs} runs
      </p>
      <p className="max-w-md text-xs text-muted-foreground">
        {product} was recommended too rarely to estimate factor effects (minimum 20 positives). Switch to a product with
        sufficient evidence to see coefficients.
      </p>
      <Button asChild variant="outline" size="sm" className="mt-1">
        <Link href="/market">Choose another product</Link>
      </Button>
    </div>
  );
}
