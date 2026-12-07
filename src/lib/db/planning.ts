/**
 * Selectors for the trip tools: the organizer's passenger list and money totals,
 * and the traveler's saved trips and trip checklist. Pure reads over DbState.
 */
import { ageOn, nowOf, verifiedPaid } from "./rules";
import { bookingView, otherBookingsSameTrip, tripView, type TripView } from "./selectors";
import type { Booking, DbState, PackageContent, PaymentStatus } from "./types";

/* ── Passenger list ─────────────────────────────────────────────────────── */

export { ageOn };

export interface ManifestRow {
  bookingId: string;
  /** Position in the booking's joiner list. */
  index: number;
  present: boolean;
  /** The same account holds another booking on this trip. */
  samePerson: boolean;
  /** 1-based position in the whole list. */
  no: number;
  name: string;
  /** On the day the trip starts. */
  age: number | null;
  /** The account that booked: the number to call about this joiner. */
  bookedBy: string;
  phone: string;
  emergencyName: string;
  emergencyPhone: string;
  paymentStatus: PaymentStatus;
  /** Money is per booking, so only its first joiner's row carries the balance. */
  balance: number | null;
}

/** Confirmed joiners, one row per seat. Requests and unpaid approvals are only counted. */
export function manifest(s: DbState, packageId: string): { rows: ManifestRow[]; unconfirmedSeats: number; totalBalance: number } {
  const pkg = s.packages.find((p) => p.id === packageId);
  const rows: ManifestRow[] = [];
  let unconfirmedSeats = 0;
  let totalBalance = 0;
  for (const b of s.bookings.filter((x) => x.packageId === packageId)) {
    if (b.status === "pending" || b.status === "awaiting_payment") unconfirmedSeats += b.seats;
    if (b.status !== "confirmed" && b.status !== "completed") continue;
    const v = bookingView(s, b.id);
    const u = s.users.find((x) => x.id === b.travelerId);
    if (!v || !pkg) continue;
    totalBalance += v.remaining;
    b.travelerNames.forEach((name, i) => {
      rows.push({
        bookingId: b.id,
        index: i,
        present: b.checkedIn?.includes(i) ?? false,
        samePerson: otherBookingsSameTrip(s, b.id).length > 0,
        no: rows.length + 1,
        name,
        age: ageOn(b.travelerBirthdates?.[i], pkg.content.startDate),
        bookedBy: u?.name ?? b.travelerNames[0],
        phone: u?.phone ?? "",
        emergencyName: b.emergencyContact?.name ?? "",
        emergencyPhone: b.emergencyContact?.phone ?? "",
        paymentStatus: b.paymentStatus,
        balance: i === 0 ? v.remaining : null,
      });
    });
  }
  return { rows, unconfirmedSeats, totalBalance };
}

/** A cell for a CSV file. Text a spreadsheet would run as a formula is kept as text. */
function csvCell(value: string | number): string {
  let t = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function toCsv(table: (string | number)[][]): string {
  return table.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

/* ── Money totals ───────────────────────────────────────────────────────── */

export interface MoneySummary {
  /** Verified payments, less refunds already sent. */
  collected: number;
  /** Balances still owed by confirmed joiners. */
  toCollect: number;
  /** Approved refunds not yet sent. */
  toRefund: number;
  /** Refunds still waiting for the organizer's answer. */
  refundsToDecide: number;
  /** What Lakbay already sent to the organizer, after its cut. */
  released: number;
}

export function moneySummary(s: DbState, organizerId: string): MoneySummary {
  const mine = new Set(s.packages.filter((p) => p.organizerId === organizerId).map((p) => p.id));
  const total: MoneySummary = { collected: 0, toCollect: 0, toRefund: 0, refundsToDecide: 0, released: 0 };
  for (const b of s.bookings.filter((x) => mine.has(x.packageId))) {
    // Travel fund money was already counted on the booking it came from.
    total.collected += verifiedPaid(s.payments.filter((p) => p.method !== "fund"), b.id);
    if (b.release) total.released += b.release.amount;
    if (b.status === "confirmed") total.toCollect += bookingView(s, b.id)?.remaining ?? 0;
    for (const r of s.refunds.filter((x) => x.bookingId === b.id)) {
      if (r.status === "recorded") total.collected -= r.amount;
      // The organizer only sends refunds on bookings already released to them.
      if (r.status === "approved" && s.bookings.find((b) => b.id === r.bookingId)?.release) total.toRefund += r.amount;
      if (r.status === "requested") total.refundsToDecide += r.amount;
    }
  }
  return total;
}

/* ── Saved trips ────────────────────────────────────────────────────────── */

export function savedTripIds(s: DbState, userId: string): string[] {
  return s.users.find((u) => u.id === userId)?.savedTripIds ?? [];
}

/** Saved trips, split into those still open to look at and those that left or were cancelled. */
export function savedTrips(s: DbState, userId: string): { open: TripView[]; gone: TripView[] } {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(nowOf(s));
  // Soonest departure first: that is what a shortlist is decided on.
  const all = savedTripIds(s, userId)
    .map((id) => tripView(s, id))
    .filter((t): t is TripView => t !== null)
    .sort((a, b) => a.c.startDate.localeCompare(b.c.startDate));
  const isOpen = (t: TripView) => t.pkg.status === "published" && t.c.startDate > today;
  return { open: all.filter(isOpen), gone: all.filter((t) => !isOpen(t)) };
}

/* ── Trip checklist ─────────────────────────────────────────────────────── */

export interface ChecklistItem {
  key: string;
  text: string;
  group: "bring" | "budget" | "own";
  done: boolean;
}

/** What the organizer asks joiners to bring, what they pay for themselves, then the traveler's own reminders. */
export function checklistOf(b: Booking, c: PackageContent): ChecklistItem[] {
  const checked = new Set(b.checklist?.checked ?? []);
  const item = (group: ChecklistItem["group"], key: string, text: string): ChecklistItem => ({ group, key, text, done: checked.has(key) });
  return [
    ...(c.thingsToBring ?? []).map((t) => item("bring", `bring:${t}`, t)),
    ...c.exclusions.map((t) => item("budget", `budget:${t}`, t)),
    ...(b.checklist?.own ?? []).map((o) => item("own", `own:${o.id}`, o.text)),
  ];
}
