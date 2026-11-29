"use client";
import { useRouter } from "next/navigation";
import { PeerRateChart, PriceVisibilityScatter } from "@/components/Charts";

type RankRow = {
  product_id: string;
  label: string;
  rate_pct: number;
  ci_low_pct: number;
  ci_high_pct: number;
  recommended: number;
  runs: number;
  evidence: string;
};
type ScatterPoint = { product_id: string; label: string; issuer: string; apr: number; rate_pct: number };

// Clicking a product selects it as the target and opens the Overview page.
export function RankedRates({ rows, target }: { rows: RankRow[]; target: string }) {
  const router = useRouter();
  return <PeerRateChart rows={rows} target={target} onSelect={(id) => id && router.push(`/overview?target=${id}`)} />;
}

export function PriceScatter({ points, target, medianApr }: { points: ScatterPoint[]; target: string; medianApr?: number }) {
  const router = useRouter();
  return <PriceVisibilityScatter points={points} target={target} medianApr={medianApr} onSelect={(id) => id && router.push(`/overview?target=${id}`)} />;
}
