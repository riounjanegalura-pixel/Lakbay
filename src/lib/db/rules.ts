import type {
  Booking,
  DbState,
  Package,
  PackageContent,
  Payment,
  PaymentStatus,
  Refund,
  RefundTerms,
} from "./types";

export const HOLD_MS = 24 * 60 * 60 * 1000;
export const GRACE_MS = 3 * 24 * 60 * 60 * 1000;
export const MAX_SEATS = 4;
/** Warn the organizer this many days before departure if the minimum is not reached. */
export const MIN_ALERT_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Slots held against the minimum: is the trip sure to go? */
export function minimumStatus(pkg: Package, bookings: Booking[]): { min: number | null; taken: number; reached: boolean; needed: number } {
  const min = pkg.content.minSlots && pkg.content.minSlots > 0 ? pkg.content.minSlots : null;
  const taken = slotsTaken(bookings, pkg.id);
  return { min, taken, reached: min === null || taken >= min, needed: min === null ? 0 : Math.max(0, min - taken) };
}

/** Whole days from `now` until the start of a Manila date (negative once started). */
export function daysUntil(date: string, now: Date): number {
  return Math.ceil((startOfDay(date).getTime() - now.getTime()) / DAY_MS);
}

export function datesChanged(before: PackageContent, after: PackageContent): boolean {
  return before.startDate !== after.startDate || before.endDate !== after.endDate;
}

/** Seats that count against a trip's capacity. */
const SLOT_HOLDING = ["pending", "awaiting_payment", "confirmed", "completed"] as const;

export function nowOf(state: Pick<DbState, "demoOffsetMs">): Date {
  return new Date(Date.now() + state.demoOffsetMs);
}

/** End of a Manila calendar day. */
export function endOfDay(date: string): Date {
  return new Date(`${date}T23:59:59.999+08:00`);
}
export function startOfDay(date: string): Date {
  return new Date(`${date}T00:00:00+08:00`);
}

export function bookingTotal(b: Pick<Booking, "pricePerSeat" | "seats">): number {
  return b.pricePerSeat * b.seats;
}
export function bookingDown(b: Pick<Booking, "downPaymentPerSeat" | "seats">): number {
  return b.downPaymentPerSeat * b.seats;
}
export function bookingBalance(b: Booking): number {
  return bookingTotal(b) - bookingDown(b);
}

export function slotsTaken(bookings: Booking[], packageId: string): number {
  return bookings
    .filter((b) => b.packageId === packageId && ((SLOT_HOLDING as readonly string[]).includes(b.status) || b.seatsKept))
    .reduce((n, b) => n + b.seats, 0);
}

export function slotsLeft(pkg: Package, bookings: Booking[]): number {
  return Math.max(0, pkg.content.totalSlots - slotsTaken(bookings, pkg.id));
}

export function verifiedPaid(payments: Payment[], bookingId: string): number {
  return payments
    .filter((p) => p.bookingId === bookingId && p.status === "verified")
    .reduce((n, p) => n + p.amount, 0);
}

/** Derive the payment status from the ledger and refunds. Never set by hand. */
export function derivePaymentStatus(
  booking: Booking,
  payments: Payment[],
  refunds: Refund[],
): PaymentStatus {
  const rf = refunds.filter((r) => r.bookingId === booking.id);
  if (rf.some((r) => r.status === "recorded")) return "refunded";
  if (rf.some((r) => r.status === "requested" || r.status === "approved")) return "refund_requested";

  const mine = payments
    .filter((p) => p.bookingId === booking.id)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  if (mine.some((p) => p.status === "submitted")) return "receipt_submitted";

  const unresolvedRejection = mine.some(
    (p) =>
      p.status === "rejected" &&
      !mine.some((q) => q.kind === p.kind && q.status !== "rejected" && q.submittedAt > p.submittedAt),
  );
  if (unresolvedRejection) return "receipt_rejected";

  const paid = verifiedPaid(payments, booking.id);
  if (paid >= bookingTotal(booking)) return "fully_paid";
  if (paid > 0) return "partially_paid";
  return "unpaid";
}

/** The payment still required next, or null. */
export function nextRequiredPayment(
  booking: Booking,
  payments: Payment[],
): { kind: "full" | "down" | "balance"; amount: number } | null {
  if (booking.status !== "awaiting_payment" && booking.status !== "confirmed") return null;
  const paid = verifiedPaid(payments, booking.id);
  if (booking.plan === "full") {
    return paid >= bookingTotal(booking) ? null : { kind: "full", amount: bookingTotal(booking) };
  }
  if (paid < bookingDown(booking)) return { kind: "down", amount: bookingDown(booking) };
  if (paid < bookingTotal(booking)) return { kind: "balance", amount: bookingBalance(booking) };
  return null;
}

export function isOverdue(booking: Booking, payments: Payment[], now: Date): boolean {
  if (booking.status !== "confirmed" || booking.plan !== "down_plus_balance") return false;
  // Payments pause while new trip dates wait for an answer; accepting sets a fresh due date.
  // Like the hold, the pause ends on the new start day, so an unanswered change cannot shield a balance forever.
  const dc = booking.dateChange;
  if (dc?.status === "open" && now.getTime() < startOfDay(dc.newStart).getTime()) return false;
  if (verifiedPaid(payments, booking.id) >= bookingTotal(booking)) return false;
  // A balance receipt waiting for review is not overdue.
  if (payments.some((p) => p.bookingId === booking.id && p.kind === "balance" && p.status === "submitted"))
    return false;
  return now.getTime() > endOfDay(booking.balanceDueDate).getTime();
}

/**
 * A hold is paused while the traveler has new dates to answer, so a slow answer does not lose the slot.
 * The pause ends on the new start day: a traveler who never answers does not hold a slot forever.
 */
export function holdPaused(booking: Booking, now: Date): boolean {
  return canAnswerDateChange(booking, now);
}

/**
 * New trip dates can be answered (accepted or declined) only before the new start day in Manila,
 * the same moment the hold and overdue pauses end. After that the change can no longer be answered.
 */
export function canAnswerDateChange(booking: Booking, now: Date): boolean {
  const dc = booking.dateChange;
  return dc?.status === "open" && now.getTime() < startOfDay(dc.newStart).getTime();
}

/** An organizer can move a live departure until its start day. */
export function canReschedule(pkg: Package, now: Date): boolean {
  return pkg.status === "published" && !!pkg.content.startDate && now.getTime() < startOfDay(pkg.content.startDate).getTime();
}

/** Today's Manila calendar date (YYYY-MM-DD). */
export function manilaDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
}

/** The organizer may cancel an overdue booking only after the grace period. */
export function graceEndsAt(booking: Booking): Date {
  return new Date(endOfDay(booking.balanceDueDate).getTime() + GRACE_MS);
}
export function canOrganizerCancelOverdue(booking: Booking, payments: Payment[], now: Date): boolean {
  return isOverdue(booking, payments, now) && now.getTime() >= graceEndsAt(booking).getTime();
}

/** Fields whose edit needs admin approval once a package is live. */
export const APPROVAL_FIELDS: (keyof PackageContent)[] = [
  "pricePerSeat",
  "downPaymentPerSeat",
  "startDate",
  "endDate",
  "balanceDueDate",
  "inclusions",
  "refundPolicy",
  "refundable",
  "refundDaysBefore",
];

export type RefundEligibility =
  | { kind: "non_refundable" }
  /** `deadline` is the last Manila date to ask (YYYY-MM-DD), or null when there is no window. */
  | { kind: "eligible"; deadline: string | null }
  | { kind: "closed"; deadline: string };

/** The Manila date `days` days before `date` (YYYY-MM-DD). */
function daysBefore(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Can a traveler with money paid ask for a refund today, by these terms? For an existing booking use `bookingRefundEligibility`. */
export function refundEligibility(c: PackageContent, now: Date): RefundEligibility {
  if (c.refundable === false) return { kind: "non_refundable" };
  const days = c.refundDaysBefore;
  if (days === undefined || days === null || !c.startDate) {
    // No window: open until the day before departure (refunds close at 00:00 Manila on the start day).
    if (c.startDate && now.getTime() >= startOfDay(c.startDate).getTime())
      return { kind: "closed", deadline: daysBefore(c.startDate, 1) };
    return { kind: "eligible", deadline: null };
  }
  // Refunds always close on the start day, so a 0-day window ends the day before, like no window.
  const deadline = daysBefore(c.startDate, Math.max(days, 1));
  return now.getTime() <= endOfDay(deadline).getTime() ? { kind: "eligible", deadline } : { kind: "closed", deadline };
}

/** The refund terms of a package, as a booking stores them. */
export function refundTermsOf(c: PackageContent): RefundTerms {
  return {
    ...(c.refundable !== undefined ? { refundable: c.refundable } : {}),
    ...(c.refundDaysBefore !== undefined && c.refundDaysBefore !== null ? { refundDaysBefore: c.refundDaysBefore } : {}),
    refundPolicy: c.refundPolicy,
  };
}

/**
 * Package content with the booking's own refund terms laid over it: an edit made after booking never
 * changes what the traveler agreed to. Dates stay the package's current ones. Older bookings without
 * a snapshot use the package as it is.
 */
export function bookingTerms(b: Booking, c: PackageContent): PackageContent {
  const t = b.refundTerms;
  if (!t) return c;
  return { ...c, refundable: t.refundable, refundDaysBefore: t.refundDaysBefore, refundPolicy: t.refundPolicy };
}

/**
 * After the dates moved: does cancelling still bring the money back? Only if the booking's own terms give a
 * refund today (refundable, window still open counting from the old date), or a refund is already open.
 */
export function dateChangeRefundable(b: Booking, c: PackageContent, refunds: Refund[], now: Date): boolean {
  if (refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"))) return true;
  return bookingRefundEligibility(b, c, now).kind === "eligible";
}

/**
 * `refundEligibility` for an existing booking. After a move, a day-limited window still counts from the date
 * before the move: suppliers may already be paid, so moving the trip never pushes the deadline later.
 * With no day limit, refunds stay open until the trip actually starts.
 */
export function bookingRefundEligibility(b: Booking, c: PackageContent, now: Date): RefundEligibility {
  const terms = bookingTerms(b, c);
  const limited = terms.refundDaysBefore !== undefined && terms.refundDaysBefore !== null;
  return refundEligibility(limited && b.dateChange ? { ...terms, startDate: b.dateChange.oldStart } : terms, now);
}

/** Refund window: empty, or a whole number of days, 0 or more. */
export function validRefundDays(days: number | undefined | null): boolean {
  return days === undefined || days === null || (Number.isInteger(days) && days >= 0);
}

export function needsApproval(before: PackageContent, after: PackageContent): boolean {
  return APPROVAL_FIELDS.some((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

/** Everything required to publish, except exclusions and photos. */
/** `now` (Date) also requires a future start date; pass it when submitting a new package. */
export function missingForPublish(c: PackageContent, now?: Date): string[] {
  const missing: string[] = [];
  if (!c.name.trim()) missing.push("name");
  if (!c.destination.trim()) missing.push("destination");
  if (!c.startDate || !c.endDate) missing.push("dates");
  else if (c.endDate < c.startDate) missing.push("an end date on or after the start date");
  else if (now && startOfDay(c.startDate).getTime() <= now.getTime()) missing.push("a start date in the future");
  if (!c.meetingPoint.trim()) missing.push("meeting point");
  if (c.itinerary.length === 0 || c.itinerary.some((d) => !d.title.trim() || !d.details.trim()))
    missing.push("day-by-day itinerary");
  if (c.inclusions.length === 0) missing.push("inclusions");
  if (!(Number.isInteger(c.pricePerSeat) && c.pricePerSeat > 0)) missing.push("price per joiner (whole pesos)");
  if (!(Number.isInteger(c.totalSlots) && c.totalSlots > 0)) missing.push("total slots (a whole number)");
  if (c.minSlots !== undefined && c.minSlots !== null && !(Number.isInteger(c.minSlots) && c.minSlots >= 1 && c.minSlots <= c.totalSlots))
    missing.push("minimum joiners (a whole number, not above total slots)");
  if (!(Number.isInteger(c.downPaymentPerSeat) && c.downPaymentPerSeat > 0 && c.downPaymentPerSeat <= c.pricePerSeat)) missing.push("down payment");
  if (!c.balanceDueDate) missing.push("balance due date");
  else if (c.startDate && c.balanceDueDate >= c.startDate) missing.push("balance due date before departure");
  if (!c.refundPolicy.trim()) missing.push("refund policy");
  if (!validRefundDays(c.refundDaysBefore)) missing.push("refund window (a whole number of days, 0 or more)");
  if (c.extraCostPerSeat !== undefined && !(Number.isInteger(c.extraCostPerSeat) && c.extraCostPerSeat >= 0)) missing.push("estimated extra expenses (whole pesos)");
  if (c.callTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.callTime)) missing.push("call time");
  return missing;
}
