const TZ = "Asia/Manila";

const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  maximumFractionDigits: 0,
});

/** "05:30" (24-hour) as "5:30 AM". */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function formatPeso(amount: number): string {
  return peso.format(amount);
}

/** "YYYY-MM-DD" (Manila calendar date) → Date at noon Manila, safe for formatting. */
function dateOnly(d: string): Date {
  return new Date(`${d}T12:00:00+08:00`);
}

export function formatDate(
  value: string | Date,
  opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" },
): string {
  const d = typeof value === "string" && value.length === 10 ? dateOnly(value) : new Date(value);
  return new Intl.DateTimeFormat("en-PH", { ...opts, timeZone: TZ }).format(d);
}

export function formatDateRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const md: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  const ey = end.slice(0, 4);
  if (start.slice(0, 7) === end.slice(0, 7))
    return `${formatDate(start, md)}–${formatDate(end, { day: "numeric" })}, ${ey}`;
  if (start.slice(0, 4) === ey) return `${formatDate(start, md)} – ${formatDate(end, md)}, ${ey}`;
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(value));
}

/** Whole days from start to end, inclusive (a Fri–Sun trip is 3 days). */
export function tripDays(start: string, end: string): number {
  const ms = dateOnly(end).getTime() - dateOnly(start).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/**
 * A refund window of `days` days, as a phrase ("up to 14 days before departure").
 * Refunds always close on the start day, so a 0-day window, or no set window (undefined or null),
 * ends the day before departure.
 * `from` names the date the window counts from (after a move: "the original departure date").
 */
export function formatRefundWindow(days: number | null | undefined, from = "departure"): string {
  if (days === undefined || days === null || days <= 0) return `until the day before ${from}`;
  return `up to ${days} ${days === 1 ? "day" : "days"} before ${from}`;
}

/** "in 5h 12m" / "in 2d" style countdown; negative → "expired". */
export function formatCountdown(toIso: string, now: Date): string {
  const ms = new Date(toIso).getTime() - now.getTime();
  if (ms <= 0) return "expired";
  const mins = Math.floor(ms / 60_000);
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
