// Shared by server and client components.
const lv = (v: string) => (v === "high" ? "High" : "Low");
export function profileLabel(cellId: number) {
  const b = (m: number) => (cellId & m ? "high" : "low");
  return `APR ${lv(b(8))} · Simplicity ${lv(b(4))} · Fee sens. ${lv(b(2))} · Rewards ${lv(b(1))}`;
}

// Compact axis label so 16 rows do not overlap, e.g. "APR L · Simp H · Fee H · Rew L".
// The full label stays available via profileLabel for tooltips.
export function profileLabelShort(cellId: number) {
  const s = (m: number) => (cellId & m ? "H" : "L");
  return `APR ${s(8)} · Simp ${s(4)} · Fee ${s(2)} · Rew ${s(1)}`;
}
