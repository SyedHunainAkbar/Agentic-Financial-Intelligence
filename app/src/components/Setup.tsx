import { DbNotConfigured } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle } from "lucide-react";

// Rendered when the database is unreachable, so a misconfigured deploy fails
// gracefully instead of crashing the page.
export function SetupNotice({ error }: { error: unknown }) {
  const msg = error instanceof DbNotConfigured ? error.message : error instanceof Error ? error.message : "Unknown error";
  return (
    <Card className="max-w-2xl gap-0">
      <CardHeader>
        <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning">
          <AlertTriangle className="size-3.5" />
          Setup required
        </div>
        <CardTitle className="text-lg">The evidence database is not reachable</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5 pt-2 text-sm">
        <p className="text-muted-foreground">{msg}</p>
        <p>
          Set <code className="rounded bg-muted px-1 py-0.5 text-xs">AFI_APP_DATABASE_URL</code> (and optionally{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">AFI_MCP_DATABASE_URL</code>) in the deployment environment. See{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">app/.env.example</code> and the repository README.
        </p>
      </CardContent>
    </Card>
  );
}

export async function safe<T>(fn: () => Promise<T>): Promise<{ data?: T; error?: unknown }> {
  try {
    return { data: await fn() };
  } catch (error) {
    return { error };
  }
}
