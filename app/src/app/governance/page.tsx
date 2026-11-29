import { getGovernance, getSystemHealth } from "@/lib/queries";
import { TESTS } from "@/lib/tests";
import { SetupNotice, safe } from "@/components/Setup";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SystemHealthCard } from "@/components/SystemHealthCard";
import { RolesTable, TestsTable, PromptsTable, UnmappedTable, AuditTable } from "./tables";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AFI · Governance" };

export default async function Governance() {
  const r = await safe(() => Promise.all([getGovernance(), getSystemHealth()]));
  if (r.error || !r.data) return <SetupNotice error={r.error} />;
  const [{ prompts, audit, unmapped, roles }, health] = r.data;

  return (
    <>
      <PageHeader
        breadcrumb={[{ label: "Govern" }, { label: "Governance" }]}
        title="Who can do what, what happened, and how the system learns"
        soWhat="Permissions are read live from Postgres with has_table_privilege. The audit trail is append only: updates and deletes raise an exception."
      />

      <div className="mb-4">
        <SystemHealthCard health={health} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Least privilege, verified live</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <RolesTable data={roles} />
            <p className="mt-3 text-xs text-muted-foreground">
              <b>Can the AI rewrite its own instructions?</b> No. The workflow role can read the prompt registry but receives “permission denied” on any write.
              Rate changes enter only through a function that requires a source URL and writes an audit event.
            </p>
          </CardContent>
        </Card>

        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Decision rights</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Business owner</dt>
              <dd>Card product lead: approves actions and the verified rate table</dd>
              <dt className="text-muted-foreground">Maintainer</dt>
              <dd>Analytics engineer: migrations, workflows, prompts</dd>
              <dt className="text-muted-foreground">Agent may</dt>
              <dd>Run approved experiments, extract, label, compute, draft proposals, flag pricing moves</dd>
              <dt className="text-muted-foreground">Human must</dt>
              <dd>Approve any action, any prompt activation, any repricing, any run beyond caps</dd>
              <dt className="text-muted-foreground">Never automated</dt>
              <dd>Changing APR or fees, publishing content, contacting customers</dd>
              <dt className="text-muted-foreground">Stop switch</dt>
              <dd>Reject or escalate a proposal; pause the request and job queues</dd>
            </dl>
          </CardContent>
        </Card>
      </div>

      <div className="mt-5">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Test scorecard</CardTitle>
            <p className="text-xs text-muted-foreground">Week 6 plan, Week 7 results</p>
          </CardHeader>
          <CardContent className="pt-2">
            <TestsTable data={TESTS as any} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Prompt registry</CardTitle>
            <p className="text-xs text-muted-foreground">One active version per prompt; activation requires an approver.</p>
          </CardHeader>
          <CardContent className="pt-2">
            <PromptsTable data={prompts} />
          </CardContent>
        </Card>

        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Extraction feedback</CardTitle>
            <p className="text-xs text-muted-foreground">Card names the product registry did not recognize. A person reviews them and adds aliases; nothing is guessed.</p>
          </CardHeader>
          <CardContent className="pt-2">
            <UnmappedTable data={unmapped} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-5">
        <Card className="gap-0">
          <CardHeader>
            <CardTitle className="text-sm font-semibold">Audit trail</CardTitle>
            <p className="text-xs text-muted-foreground">Latest 40 events, append only</p>
          </CardHeader>
          <CardContent className="pt-2">
            <AuditTable data={audit} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
