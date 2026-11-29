// Shared by server and client components.
const lv = (v: string) => (v === "high" ? "High" : "Low");
export function profileLabel(cellId: number) {
  const b = (m: number) => (cellId & m ? "high" : "low");
  return `APR ${lv(b(8))} · Simplicity ${lv(b(4))} · Fee sens. ${lv(b(2))} · Rewards ${lv(b(1))}`;
}
