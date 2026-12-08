/** Read-only views for the admin audit log and the two overview pages. */
import { manilaDate, verifiedPaid } from "./rules";
import type { Booking, DbState, TimelineKind } from "./types";

export interface AuditRow {
  at: string;
  /** Who did it, in words. */
  who: string;
  /** An admin or organizer action, or the booking event's kind. */
  action: string | { kind: TimelineKind };
  subject: string;
  note?: string;
}

/** Everything that happened, newest first: admin and organizer actions, then every booking's timeline. */
export function auditTrail(s: DbState): AuditRow[] {
  const name = (id: string) => s.users.find((u) => u.id === id)?.name ?? id;
  const rows: AuditRow[] = (s.audit ?? []).map((a) => ({ at: a.at, who: name(a.actorId), action: a.action, subject: a.subject }));
  for (const b of s.bookings) {
    const pkg = s.packages.find((p) => p.id === b.packageId);
    const brand = s.organizers.find((o) => o.userId === pkg?.organizerId)?.brand ?? "Organizer";
    const who = { traveler: b.travelerNames[0], organizer: brand, admin: "Lakbay admin", system: "Lakbay (automatic)" };
    for (const e of b.timeline)
      rows.push({ at: e.at, who: who[e.actor], action: { kind: e.kind }, subject: `${pkg?.content.name ?? "Trip"} · ${b.id}`, note: e.note });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

export interface Bar {
  label: string;
  value: number;
  /** What to print beside the bar when the number alone is not enough. */
  text?: string;
  /** The bar's full length, when it is not simply the largest value. */
  max?: number;
}

const mine = (s: DbState, organizerId?: string): Booking[] =>
  organizerId ? s.bookings.filter((b) => s.packages.some((p) => p.id === b.packageId && p.organizerId === organizerId)) : s.bookings;

/** Verified money by the month it was verified, for the last six months. Travel fund payments are not new money. */
export function paymentsByMonth(s: DbState, now: Date, organizerId?: string): Bar[] {
  const ids = new Set(mine(s, organizerId).map((b) => b.id));
  const [y, m] = manilaDate(now).split("-").map(Number);
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
    const key = d.toISOString().slice(0, 7);
    const paid = s.payments.filter((p) => ids.has(p.bookingId) && p.method !== "fund" && manilaDate(new Date(p.decidedAt ?? p.submittedAt)).startsWith(key));
    const value = [...ids].reduce((sum, id) => sum + verifiedPaid(paid, id), 0);
    return { label: new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "UTC" }).format(d), value };
  });
}

const STATUS: [Booking["status"][], string][] = [
  [["pending"], "Waiting for approval"],
  [["awaiting_payment"], "Waiting for payment"],
  [["confirmed"], "Confirmed"],
  [["completed"], "Completed"],
  [["cancelled", "declined", "expired"], "Cancelled or declined"],
];

export function bookingsByStatus(s: DbState, organizerId?: string): Bar[] {
  const rows = mine(s, organizerId);
  return STATUS.map(([statuses, label]) => ({ label, value: rows.filter((b) => statuses.includes(b.status)).length }));
}
