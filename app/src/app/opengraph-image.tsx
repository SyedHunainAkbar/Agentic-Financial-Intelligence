import { ImageResponse } from "next/og";
import { getBriefing } from "@/lib/queries";

export const runtime = "nodejs";
export const alt = "AFI · Agentic Financial Intelligence";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const pct1 = (v: number) => `${v.toFixed(1)}%`;

export default async function OpengraphImage() {
  // Live headline when the database is reachable; a safe static fallback if not.
  let headline = "AI assistants recommend Quicksilver in 8.6% of conversations, and it carries the highest rate in its group.";
  let kpis: { label: string; value: string }[] = [
    { label: "AI recommendation rate", value: "8.6%" },
    { label: "Strongest profile", value: "80.0%" },
    { label: "Gap to peer median", value: "+25 bps" },
    { label: "Cost per experiment", value: "$0.49" },
  ];
  try {
    const b = await getBriefing("capone_quicksilver");
    if (b) {
      headline = `AI assistants recommend ${b.target.product_name} in ${pct1(b.rate_pct)} of conversations${b.isHighest ? ", and it carries the highest rate in its group." : "."}`;
      kpis = [
        { label: "AI recommendation rate", value: pct1(b.rate_pct) },
        { label: "Strongest profile", value: b.best ? pct1(b.best.rate_pct) : "n/a" },
        { label: "Gap to peer median", value: b.gapBps !== null ? `${b.gapBps >= 0 ? "+" : ""}${b.gapBps} bps` : "n/a" },
        { label: "Cost per experiment", value: `$${b.costPerExperiment.toFixed(2)}` },
      ];
    }
  } catch {
    /* keep fallback */
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#0b0f10",
          backgroundImage: "radial-gradient(900px 500px at 0% -10%, rgba(45,212,191,0.18), transparent 60%)",
          color: "#f4f4f5",
          padding: "64px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: "#0F766E", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 800, color: "#fff" }}>
            A
          </div>
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 1 }}>AFI · Agentic Financial Intelligence</div>
        </div>

        <div style={{ display: "flex", fontSize: 46, fontWeight: 700, lineHeight: 1.15, marginTop: 48, maxWidth: 1040 }}>{headline}</div>

        <div style={{ display: "flex", gap: 24, marginTop: "auto" }}>
          {kpis.map((k) => (
            <div key={k.label} style={{ display: "flex", flexDirection: "column", flex: 1, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: "20px 22px" }}>
              <div style={{ fontSize: 15, color: "#a1a1aa", textTransform: "uppercase", letterSpacing: 1 }}>{k.label}</div>
              <div style={{ fontSize: 40, fontWeight: 800, color: "#2DD4BF", marginTop: 8 }}>{k.value}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
