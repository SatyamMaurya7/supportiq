const IST = 330 * 60_000; // IST = UTC+5:30, DST nahi hota
const DAY = 86_400_000;

export const dayKey = (t: number) => new Date(t + IST).toISOString().slice(0, 10);
const startOfDay = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;

export type DateRange = { from: Date; to: Date; label: string; days: string[] };

export function parseRange(q: { range?: unknown; from?: unknown; to?: unknown }): DateRange | null {
  const now = Date.now();
  const r = typeof q.range === "string" ? q.range : "7d";
  let start: number;
  let end = now;
  let label: string;

  if (r === "today") {
    start = startOfDay(now);
    label = "Today";
  } else if (r === "7d") {
    start = startOfDay(now) - 6 * DAY;
    label = "Last 7 days";
  } else if (r === "30d") {
    start = startOfDay(now) - 29 * DAY;
    label = "Last 30 days";
  } else if (r === "custom") {
    const f = String(q.from ?? "");
    const t = String(q.to ?? "");
    const re = /^\d{4}-\d{2}-\d{2}$/;
    if (!re.test(f) || !re.test(t)) return null;
    start = new Date(`${f}T00:00:00+05:30`).getTime();
    end = new Date(`${t}T23:59:59.999+05:30`).getTime();
    if (isNaN(start) || isNaN(end) || end < start || end - start > 366 * DAY) return null;
    label = `${f} to ${t}`;
  } else {
    return null;
  }

  const days: string[] = [];
  for (let d = startOfDay(start); d <= end; d += DAY) days.push(dayKey(d));
  return { from: new Date(start), to: new Date(end), label, days };
}