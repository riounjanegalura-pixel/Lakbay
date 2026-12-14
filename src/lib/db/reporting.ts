/** Read-only views for the admin audit log and the two overview pages. */
import { payoutRows } from "./organizer-selectors";
import { heldAmount, manilaDate, minimumStatus, verifiedPaid } from "./rules";
import type { AuditEntry, Booking, DbState, TimelineKind } from "./types";

export interface AuditRow {
  at: string;
  /** Who did it, in words. */
  who: string;
  /** An admin or organizer action, or the booking event's kind. */
  action: string | { kind: TimelineKind };
  /** What it was about: the trip for a booking event. */
  subject: string;
  /** The kind of record behind the entry, and its id when it can be told. */
  record?: "booking" | "organizer" | "listing" | "report";
  ref?: string;
  note?: string;
}

/** Admin and organizer actions about an organizer or a listing (their stored subject is its name). */
const ORGANIZER_ACTIONS = ["Verified an organizer", "Sent organizer documents back", "Suspended an organizer", "Lifted a suspension"];
const LISTING_ACTIONS = ["Approved a listing", "Sent a listing back", "Removed a trip", "Cancelled a departure"];

/** Which record an admin or organizer action was about. Older entries carry only a name, so an id is used only when one matches. */
function recordOf(s: DbState, a: AuditEntry): Pick<AuditRow, "record" | "ref" | "subject"> {
  const tripName = (packageId?: string | null) => s.packages.find((p) => p.id === packageId)?.content.name;
  const only = (ids: string[]) => (ids.length === 1 ? ids[0] : undefined);
  if (a.action === "Released a payout") {
    const ref = a.subject.replace(/^Booking /, "");
    return { record: "booking", ref, subject: tripName(s.bookings.find((b) => b.id === ref)?.packageId) || a.subject };
  }
  if (a.action === "Resolved a report") {
    const ref = a.subject.replace(/^Report /, "");
    const report = s.reports.find((x) => x.id === ref);
    const packageId = report?.packageId ?? s.bookings.find((b) => b.id === report?.bookingId)?.packageId;
    return { record: "report", ref, subject: tripName(packageId) || a.subject };
  }
  if (a.action.startsWith("Decided a late payment")) {
    // Stored with the payment id: the record to open is its booking.
    const b = s.bookings.find((x) => x.id === s.payments.find((p) => p.id === a.ref)?.bookingId);
    return b ? { record: "booking", ref: b.id, subject: tripName(b.packageId) || a.subject } : { subject: a.subject };
  }
  if (ORGANIZER_ACTIONS.includes(a.action))
    return { record: "organizer", ref: a.ref ?? only(s.organizers.filter((o) => o.brand === a.subject).map((o) => o.userId)), subject: a.subject };
  if (LISTING_ACTIONS.includes(a.action))
    return { record: "listing", ref: a.ref ?? only(s.packages.filter((p) => p.content.name === a.subject).map((p) => p.id)), subject: a.subject || "Untitled" };
  return { subject: a.subject };
}

/** Everything that happened, newest first: admin and organizer actions, then every booking's timeline. */
export function auditTrail(s: DbState): AuditRow[] {
  const name = (id: string) => s.users.find((u) => u.id === id)?.name ?? id;
  const rows: AuditRow[] = (s.audit ?? []).map((a) => ({ at: a.at, who: name(a.actorId), action: a.action, ...recordOf(s, a) }));
  for (const b of s.bookings) {
    const pkg = s.packages.find((p) => p.id === b.packageId);
    const brand = s.organizers.find((o) => o.userId === pkg?.organizerId)?.brand ?? "Organizer";
    const who = { traveler: b.travelerNames[0], organizer: brand, admin: "Lakbay admin", system: "Lakbay (automatic)" };
    for (const e of b.timeline)
      rows.push({ at: e.at, who: who[e.actor], action: { kind: e.kind }, subject: pkg?.content.name || "Trip", record: "booking", ref: b.id, note: e.note });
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

/**
 * Verified money by the month it was verified, for the last six months. Lakbay credit spent on a booking counts
 * there; money sent back or turned into credit comes off the booking it came from (its latest payments first).
 */
export function paymentsByMonth(s: DbState, now: Date, organizerId?: string): Bar[] {
  const months = new Map<string, number>();
  for (const b of mine(s, organizerId)) {
    let gone = verifiedPaid(s.payments, b.id) - heldAmount(b.id, s.payments, s.refunds, s.credits);
    const paid = s.payments
      .filter((p) => p.bookingId === b.id)
      .map((p) => ({ at: p.decidedAt ?? p.submittedAt, amount: verifiedPaid([p], b.id) }))
      .sort((x, y) => y.at.localeCompare(x.at));
    for (const p of paid) {
      const off = Math.min(gone, p.amount);
      gone -= off;
      const key = manilaDate(new Date(p.at)).slice(0, 7);
      months.set(key, (months.get(key) ?? 0) + p.amount - off);
    }
  }
  const [y, m] = manilaDate(now).split("-").map(Number);
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
    const value = months.get(d.toISOString().slice(0, 7)) ?? 0;
    return { label: new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "UTC" }).format(d), value };
  });
}

const STATUS: [Booking["status"][], string][] = [
  [["awaiting_payment"], "Waiting for payment"],
  [["confirmed"], "Confirmed"],
  [["completed"], "Completed"],
  [["cancelled", "declined", "expired"], "Cancelled or declined"],
];

export function bookingsByStatus(s: DbState, organizerId?: string): Bar[] {
  const rows = mine(s, organizerId);
  return STATUS.map(([statuses, label]) => ({ label, value: rows.filter((b) => statuses.includes(b.status)).length }));
}

/** An organizer's upcoming published departures, soonest first, for the seats chart. */
export function seatsByDeparture(s: DbState, organizerId: string, now: Date) {
  const today = manilaDate(now);
  return s.packages
    .filter((p) => p.organizerId === organizerId && p.status === "published" && p.content.startDate >= today)
    .sort((a, b) => a.content.startDate.localeCompare(b.content.startDate))
    .map((p) => {
      const { taken, min } = minimumStatus(p, s.bookings, s.payments);
      return { id: p.id, name: p.content.name, startDate: p.content.startDate, endDate: p.content.endDate, total: p.content.totalSlots, taken, min };
    });
}

/** What Lakbay is holding, what can be released now, and this Manila month's releases. */
export function lakbayMoney(s: DbState, now: Date) {
  const { held } = payoutRows(s, now);
  const month = manilaDate(now).slice(0, 7);
  const releases = s.bookings.flatMap((b) => (b.release && manilaDate(new Date(b.release.at)).startsWith(month) ? [b.release] : []));
  return {
    held: held.reduce((n, h) => n + h.amount, 0),
    heldBookings: held.length,
    ready: held.filter((h) => !h.refusal).length,
    releasedThisMonth: releases.reduce((n, x) => n + x.amount, 0),
    feeThisMonth: releases.reduce((n, x) => n + x.cut, 0),
  };
}
