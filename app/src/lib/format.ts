// Single shared timestamp formatter for everything shown to a user. All
// user-facing times are rendered in America/Phoenix with an "MST" label so the
// Briefing, Pricing, Actions and other surfaces agree. Only /api/health keeps
// raw ISO "Z" times. Phoenix does not observe DST, so the offset is fixed.
const TZ = "America/Phoenix";

function toDate(input: string | number | Date | null | undefined): Date | null {
  if (input === null || input === undefined || input === "") return null;
  const d = input instanceof Date ? input : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

// e.g. "2026-11-28 17:28 MST"
export function formatTimestamp(input: string | number | Date | null | undefined, fallback = "n/a"): string {
  const d = toDate(input);
  if (!d) return fallback;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} MST`;
}

// Date only, e.g. "2026-11-28 MST"
export function formatDate(input: string | number | Date | null | undefined, fallback = "n/a"): string {
  const d = toDate(input);
  if (!d) return fallback;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} MST`;
}
