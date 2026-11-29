import { Github } from "lucide-react";

const SOURCE_URL = "https://github.com/SyedHunainAkbar/Agentic-Financial-Intelligence";

export type FooterMeta = {
  dataAsOf: string | null;
  experimentId: string | null;
  model: string | null;
  region: string;
};

function Item({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono text-foreground/80 tabnum">{value}</span>
    </span>
  );
}

export function FooterBar({ meta }: { meta: FooterMeta }) {
  return (
    <footer className="sticky bottom-0 z-30 flex h-6 items-center gap-4 overflow-x-auto border-t bg-background px-4 text-[11px] whitespace-nowrap md:px-6">
      <Item label="Data as of" value={meta.dataAsOf ?? "n/a"} />
      <Item label="Experiment" value={meta.experimentId ?? "n/a"} />
      <Item label="Model" value={meta.model ?? "n/a"} />
      <Item label="Region" value={meta.region} />
      <a
        href={SOURCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="ml-auto flex items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        <Github className="size-3" />
        Source code
      </a>
    </footer>
  );
}
