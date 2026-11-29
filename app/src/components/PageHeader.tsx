import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { PageHeaderActions, type CsvExport } from "@/components/PageHeaderActions";

export type Crumb = { label: string };

// Page header bar: breadcrumb, H1 (22px semibold), so-what line (14px), and a
// right-hand action cluster (Data-as-of chip, Export menu, Copy link), plus any
// page-specific actions passed in.
export function PageHeader({
  breadcrumb,
  title,
  soWhat,
  actions,
  dataAsOf,
  csv,
  pngName,
}: {
  breadcrumb: Crumb[];
  title: string;
  soWhat: string;
  actions?: React.ReactNode;
  dataAsOf?: string;
  csv?: CsvExport;
  pngName?: string;
}) {
  return (
    <header className="mb-5">
      <nav aria-label="Breadcrumb" className="mb-1.5 flex items-center gap-1 text-xs text-muted-foreground">
        {breadcrumb.map((c, i) => (
          <Fragment key={c.label + i}>
            {i > 0 && <ChevronRight className="size-3" />}
            <span className={i === breadcrumb.length - 1 ? "text-foreground/80" : ""}>{c.label}</span>
          </Fragment>
        ))}
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{soWhat}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
          {dataAsOf && <PageHeaderActions dataAsOf={dataAsOf} csv={csv} pngName={pngName} />}
        </div>
      </div>
    </header>
  );
}
