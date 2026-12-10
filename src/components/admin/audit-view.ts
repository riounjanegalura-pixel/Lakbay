import { EVENT } from "@/components/bookings/booking-labels";
import type { AuditRow } from "@/lib/db/reporting";

export type PageSlot = number | "gap-start" | "gap-end";

/**
 * First, last, current and its neighbours, with a gap for what is left out.
 * Past seven pages it is always seven slots, so Next never moves.
 */
export function pageList(page: number, total: number): PageSlot[] {
  const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (total <= 7) return run(1, total);
  if (page <= 4) return [...run(1, 5), "gap-end", total];
  if (page >= total - 3) return [1, "gap-start", ...run(total - 4, total)];
  return [1, "gap-start", ...run(page - 1, page + 1), "gap-end", total];
}

/** The log names who did it in its own column, so "by the organizer" would say it twice. */
export function auditTitle(action: AuditRow["action"]): string {
  return typeof action === "string" ? action : EVENT[action.kind].title.replace(/ by the organizer$/, "");
}

const PAGE_OF = { organizer: "/admin/organizers", listing: "/admin/listings", report: "/admin/reports" } as const;

/** Where "Go to record" leads, or null when the entry has no record to open. */
export function recordHref({ record, ref, action }: AuditRow): string | null {
  if (!record) return null;
  if (record !== "booking") return PAGE_OF[record];
  if (action === "Released a payout") return "/admin/payouts";
  const payment = typeof action !== "string" && action.kind.startsWith("receipt_");
  return `/admin/bookings/${ref}${payment ? "#payments" : ""}`;
}

/** The other entries about the same record. */
export function sameRecord(rows: AuditRow[], row: AuditRow): AuditRow[] {
  if (!row.ref) return [];
  // The log is rebuilt on every render, so the open entry is found by what it says, and only once.
  const key = (r: AuditRow) => JSON.stringify([r.at, r.who, r.action, r.note]);
  const same = rows.filter((r) => r.record === row.record && r.ref === row.ref);
  const self = same.findIndex((r) => key(r) === key(row));
  return same.filter((_, i) => i !== self);
}
