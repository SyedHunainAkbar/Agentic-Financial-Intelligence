import { Skeleton } from "@/components/ui/skeleton";

// Placeholder sized to the final chart so Recharts mounting causes no layout
// shift. Pass the same height the chart will render at.
export function ChartSkeleton({ height = 260, bars }: { height?: number; bars?: number }) {
  if (bars) {
    return (
      <div className="flex flex-col justify-center gap-2" style={{ height }} aria-hidden>
        {Array.from({ length: bars }).map((_, i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="h-3 w-40 shrink-0" />
            <Skeleton className="h-3" style={{ width: `${20 + ((i * 37) % 70)}%` }} />
          </div>
        ))}
      </div>
    );
  }
  return <Skeleton className="w-full rounded-md" style={{ height }} aria-hidden />;
}
