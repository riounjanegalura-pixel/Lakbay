import type {
  Booking,
  Credit,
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
/** Warn the organizer this many days before departure if the minimum is not reached. */
export const MIN_ALERT_DAYS = 14;
/** Full payment is due at least this many days before departure. */
export const BALANCE_DAYS = 30;
/** A cash refund reaches the traveler within this many days of being asked for or decided. */
export const REFUND_DAYS = 7;
export const refundDueBy = (r: { requestedAt: string; decidedAt?: string }) => new Date(Date.parse(r.decidedAt ?? r.requestedAt) + REFUND_DAYS * 86_400_000).toISOString();
/** An unpaid balance this many days before departure cancels the booking; the down payment stays with the organizer. */
export const FORFEIT_DAYS = 7;
/** Joiner changes close this many days before departure. */
export const SWAP_CLOSE_DAYS = 3;
/** Lakbay holds every payment and keeps this share of what it releases. */
export const LAKBAY_CUT = 0.1;
/** Demo placeholders for where travelers send money. No real account. */
export const LAKBAY_GCASH = "0900 000 0000";
export const LAKBAY_BANK = "Bank 0000 0000 00 · Lakbay";
const DAY_MS = 24 * 60 * 60 * 1000;

/** Paid seats against the minimum: is the trip sure to go? A receipt still waiting for review holds a slot but does not count. */
export function minimumStatus(pkg: Package, bookings: Booking[], payments: Payment[]): { min: number | null; taken: number; reached: boolean; needed: number } {
  const min = pkg.content.minSlots && pkg.content.minSlots > 0 ? pkg.content.minSlots : null;
  const taken = slotsTaken(
    bookings.filter((b) => b.seatsKept || verifiedPaid(payments, b.id) > 0),
    payments,
    pkg.id,
  );
  return { min, taken, reached: min === null || taken >= min, needed: min === null ? 0 : Math.max(0, min - taken) };
}

/** Whole days from `now` until the start of a Manila date (negative once started). */
export function daysUntil(date: string, now: Date): number {
  return Math.ceil((startOfDay(date).getTime() - now.getTime()) / DAY_MS);
}

export function datesChanged(before: PackageContent, after: PackageContent): boolean {
  return before.startDate !== after.startDate || before.endDate !== after.endDate;
}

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

/** A refund that is still on its way: waiting to be sent (older data: asked, or approved by one side). */
export function isOpenRefund(r: Pick<Refund, "status">): boolean {
  return r.status === "requested" || r.status === "organizer_approved" || r.status === "approved";
}

export const DEFAULT_FEE_PERCENT = 10;

/** What comes back after the processing fee, in whole pesos. */
export function refundAfterFee(paid: number, percent: number): number {
  return paid - Math.round((paid * percent) / 100);
}

/** The fee this booking was made under. */
export function feePercent(b: Booking, c: PackageContent): number {
  return bookingTerms(b, c).processingFeePercent ?? DEFAULT_FEE_PERCENT;
}

/** Who sends an approved refund: Lakbay while it still holds the money, else the organizer it was released to. */
export function refundSender(b: Pick<Booking, "release">): "organizer" | "admin" {
  return b.release ? "organizer" : "admin";
}

export function bookingTotal(b: Pick<Booking, "pricePerSeat" | "seats" | "seatPrices">): number {
  return b.seatPrices ? b.seatPrices.reduce((n, p) => n + p, 0) : b.pricePerSeat * b.seats;
}
/** A seat's down payment is never more than that seat's price. */
export function bookingDown(b: Pick<Booking, "downPaymentPerSeat" | "seats" | "seatPrices">): number {
  return b.seatPrices ? b.seatPrices.reduce((n, p) => n + Math.min(b.downPaymentPerSeat, p), 0) : b.downPaymentPerSeat * b.seats;
}

export type AgeBand = "adult" | "child" | "infant";

/** By age on the start date: under 3 infant, 3 to 11 child, else adult (also when the birth date is unknown). */
export function ageBand(birthdate: string, startDate: string): AgeBand {
  const age = ageOn(birthdate, startDate);
  return age === null || age >= 12 ? "adult" : age >= 3 ? "child" : "infant";
}

export function seatPrice(c: Pick<PackageContent, "startDate" | "pricePerSeat" | "childPricePerSeat" | "infantPricePerSeat">, birthdate: string): number {
  const band = ageBand(birthdate, c.startDate);
  const own = band === "child" ? c.childPricePerSeat : band === "infant" ? c.infantPricePerSeat : undefined;
  return own ?? c.pricePerSeat;
}
export function bookingBalance(b: Booking): number {
  return bookingTotal(b) - bookingDown(b);
}

/** A Philippine mobile number as 09XXXXXXXXX, or null. Accepts spaces, dashes, +63 and the number without its leading 0. */
export function gcashNumber(input: string): string | null {
  const n = input.replace(/[\s-]/g, "").replace(/^\+?63/, "0").replace(/^9(?=\d{9}$)/, "09");
  return /^09\d{9}$/.test(n) ? n : null;
}

/**
 * Does this booking take its seats? Only once money is in: a receipt waiting for review or a verified payment
 * (travel fund credit included). An unpaid booking takes none. Confirmed and completed bookings always do,
 * and so do seats given up with money kept (`seatsKept`).
 */
export function holdsSeats(b: Booking, payments: Payment[]): boolean {
  if (b.seatsKept) return true;
  if (b.status === "confirmed" || b.status === "completed") return true;
  if (b.status !== "awaiting_payment") return false;
  return payments.some((p) => p.bookingId === b.id && (p.status === "submitted" || p.status === "verified"));
}

/** One account holds at most one of these per trip. A cancelled or expired booking does not count. */
export function liveBookingOnTrip(bookings: Booking[], travelerId: string, packageId: string): Booking | undefined {
  return bookings.find(
    (b) => b.travelerId === travelerId && b.packageId === packageId && (b.status === "awaiting_payment" || b.status === "confirmed" || b.status === "completed"),
  );
}

export function slotsTaken(bookings: Booking[], payments: Payment[], packageId: string): number {
  return bookings
    .filter((b) => b.packageId === packageId && holdsSeats(b, payments))
    .reduce((n, b) => n + b.seats, 0);
}

export function slotsLeft(pkg: Package, bookings: Booking[], payments: Payment[]): number {
  return Math.max(0, pkg.content.totalSlots - slotsTaken(bookings, payments, pkg.id));
}

/**
 * A booking waiting for its first money that no longer fits: the free seats left (fewer than it needs).
 * Null when it already holds its seats, still fits, or is not waiting for payment.
 */
export function seatShortfall(pkg: Package, b: Booking, bookings: Booking[], payments: Payment[]): number | null {
  if (b.status !== "awaiting_payment" || holdsSeats(b, payments)) return null;
  const free = slotsLeft(pkg, bookings, payments);
  return free >= b.seats ? null : free;
}

export function verifiedPaid(payments: Payment[], bookingId: string): number {
  return payments
    .filter((p) => p.bookingId === bookingId && p.status === "verified")
    .reduce((n, p) => n + p.amount, 0);
}

/** The part of a booking's verified payments that came from Lakbay credit. */
export function creditUsed(payments: Payment[], bookingId: string): number {
  return verifiedPaid(payments.filter((p) => p.method === "fund"), bookingId);
}

/** Derive the payment status from the ledger and refunds. Never set by hand. */
export function derivePaymentStatus(
  booking: Booking,
  payments: Payment[],
  refunds: Refund[],
): PaymentStatus {
  const rf = refunds.filter((r) => r.bookingId === booking.id);
  if (rf.some((r) => r.status === "recorded" && !r.keepsBooking)) return "refunded";
  if (rf.some((r) => isOpenRefund(r))) return "refund_requested";

  const mine = payments
    .filter((p) => p.bookingId === booking.id)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  if (mine.some((p) => p.status === "submitted")) return "receipt_submitted";

  const unresolvedRejection = mine.some(
    (p) =>
      p.status === "rejected" &&
      p.method !== "fund" && // credit handed back to the fund, not a bad receipt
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
  // The amount still missing, so a part payment is topped up and never paid twice.
  const total = bookingTotal(booking);
  if (booking.plan === "full") return paid >= total ? null : { kind: "full", amount: total - paid };
  if (paid < bookingDown(booking)) return { kind: "down", amount: bookingDown(booking) - paid };
  if (paid < total) return { kind: "balance", amount: total - paid };
  return null;
}

/**
 * A QR code PayMongo has not answered about yet. Like a receipt waiting for review, it stops the clock:
 * the money may already be paid. After a day it stops counting, so an unanswerable code holds nothing forever.
 */
export function qrPending(booking: Pick<Booking, "qr">, now: Date): boolean {
  return !!booking.qr && now.getTime() - new Date(booking.qr.createdAt).getTime() < HOLD_MS;
}

/** How long an unanswered code keeps its hold, in case nobody has the app open to ask PayMongo. */
export const QR_HOLD_MS = 2 * DAY_MS;

export function isOverdue(booking: Booking, payments: Payment[], now: Date): boolean {
  if (booking.status !== "confirmed" || booking.plan !== "down_plus_balance") return false;
  // A late-payment review (waiting or decided) settles this booking's money: never overdue, so never cancelled for it.
  if (payments.some((p) => p.bookingId === booking.id && p.lateReview)) return false;
  // Payments pause while new trip dates wait for an answer; accepting sets a fresh due date.
  // Like the hold, the pause ends on the new start day, so an unanswered change cannot shield a balance forever.
  const dc = booking.dateChange;
  if (dc?.status === "open" && now.getTime() < startOfDay(dc.newStart).getTime()) return false;
  if (verifiedPaid(payments, booking.id) >= bookingTotal(booking)) return false;
  // A balance receipt waiting for review is not overdue.
  if (payments.some((p) => p.bookingId === booking.id && p.kind === "balance" && p.status === "submitted"))
    return false;
  if (booking.qr?.kind === "balance" && qrPending(booking, now)) return false;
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

/** The booking's balance is still unpaid on the forfeit day (a week before departure): the down payment is kept and the seat stays empty. */
export function balanceForfeited(booking: Booking, payments: Payment[], refunds: Refund[], startDate: string, now: Date): boolean {
  if (!isOverdue(booking, payments, now)) return false;
  // A booking that went through a date change keeps the manual path: its balance date moved with the trip.
  if (booking.dateChange) return false;
  if (refunds.some((r) => r.bookingId === booking.id && isOpenRefund(r))) return false;
  return now.getTime() >= startOfDay(daysBefore(startDate, FORFEIT_DAYS)).getTime();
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
  "name",
  "destination",
  "itinerary",
  "exclusions",
  "pricePerSeat",
  "childPricePerSeat",
  "infantPricePerSeat",
  "downPaymentPerSeat",
  "startDate",
  "endDate",
  "balanceDueDate",
  "inclusions",
  "refundPolicy",
  "refundable",
  "refundDaysBefore",
  "processingFeePercent",
];

export type RefundEligibility =
  | { kind: "non_refundable" }
  /** `deadline` is the last Manila date to ask (YYYY-MM-DD), or null when there is no window. */
  | { kind: "eligible"; deadline: string | null }
  | { kind: "closed"; deadline: string };

/** The balance due date a new booking gets: the organizer's date, but never later than 30 days before departure. */
export function balanceDueFor(c: Pick<PackageContent, "startDate" | "balanceDueDate">): string {
  if (!c.startDate) return c.balanceDueDate;
  const latest = daysBefore(c.startDate, BALANCE_DAYS);
  return c.balanceDueDate && c.balanceDueDate < latest ? c.balanceDueDate : latest;
}

/** Whole years between a birth date and `on` (both YYYY-MM-DD), or null when unknown. */
export function ageOn(birth: string | undefined, on: string): number | null {
  if (!birth || !on) return null;
  const years = Number(on.slice(0, 4)) - Number(birth.slice(0, 4));
  const age = on.slice(5) < birth.slice(5) ? years - 1 : years;
  return Number.isFinite(age) && age >= 0 ? age : null;
}

/** The Manila date `days` days before `date` (YYYY-MM-DD). */
export function daysBefore(date: string, days: number): string {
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
    ...(c.processingFeePercent !== undefined ? { processingFeePercent: c.processingFeePercent } : {}),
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
  return { ...c, refundable: t.refundable, refundDaysBefore: t.refundDaysBefore, refundPolicy: t.refundPolicy, processingFeePercent: t.processingFeePercent };
}

/**
 * `refundEligibility` for an existing booking. After a move, a day-limited window still counts from the date
 * before the move: suppliers may already be paid, so moving the trip never pushes the deadline later.
 * With no day limit, refunds stay open until the trip actually starts.
 */
export function bookingRefundEligibility(b: Booking, c: PackageContent, now: Date): RefundEligibility {
  const terms = bookingTerms(b, c);
  const limited = terms.refundDaysBefore !== undefined && terms.refundDaysBefore !== null;
  const result = refundEligibility(limited && b.dateChange ? { ...terms, startDate: b.dateChange.oldStart } : terms, now);
  // A trip moved earlier must not keep refunds open past its real start: once the current dates begin, the window is shut.
  if (result.kind === "eligible" && c.startDate && now.getTime() >= startOfDay(c.startDate).getTime())
    return { kind: "closed", deadline: daysBefore(c.startDate, 1) };
  return result;
}

/**
 * Can a traveler move a paid booking to another departure today? The window closes the day refunds do, whether or not
 * the package is refundable: after that suppliers are paid (the adviser's one-month rule for international trips).
 */
export function rebookWindow(b: Booking, c: PackageContent, now: Date): RefundEligibility {
  const own: Booking = b.refundTerms ? { ...b, refundTerms: { ...b.refundTerms, refundable: undefined } } : b;
  return bookingRefundEligibility(own, { ...c, refundable: undefined }, now);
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
  for (const [price, label] of [[c.childPricePerSeat, "child"], [c.infantPricePerSeat, "infant"]] as const)
    if (price !== undefined && !(Number.isInteger(price) && price >= 0 && price <= c.pricePerSeat)) missing.push(`${label} price (whole pesos, up to the adult price)`);
  if (!c.balanceDueDate) missing.push("balance due date");
  else if (c.startDate && c.balanceDueDate > daysBefore(c.startDate, BALANCE_DAYS)) missing.push("balance due date at least 30 days before departure");
  if (!c.refundPolicy.trim()) missing.push("refund policy");
  const fee = c.processingFeePercent;
  if (fee !== undefined && !(Number.isInteger(fee) && fee >= 0 && fee <= 100)) missing.push("processing fee (a whole percent, 0 to 100)");
  if (!validRefundDays(c.refundDaysBefore)) missing.push("refund window (a whole number of days, 0 or more)");
  if (c.extraCostPerSeat !== undefined && !(Number.isInteger(c.extraCostPerSeat) && c.extraCostPerSeat >= 0)) missing.push("estimated extra expenses (whole pesos)");
  if (c.callTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.callTime)) missing.push("call time");
  return missing;
}

/**
 * The first day after which Lakbay may release a booking's money is the day after this date: the later of the
 * full-payment deadline and the last day of the refund window. Non-refundable: the payment deadline.
 * No day limit: the day before the trip.
 */
export function releaseDate(b: Booking, c: PackageContent): string {
  const terms = bookingTerms(b, c);
  if (terms.refundable === false) return b.balanceDueDate;
  const days = terms.refundDaysBefore;
  const limited = days !== undefined && days !== null;
  // After a move a day-limited window still counts from the old date, like bookingRefundEligibility.
  const start = limited && b.dateChange ? b.dateChange.oldStart : terms.startDate;
  const windowEnd = daysBefore(start, limited ? Math.max(days, 1) : 1);
  return windowEnd > b.balanceDueDate ? windowEnd : b.balanceDueDate;
}

/**
 * Money Lakbay still holds for a booking: verified payments less refunds already sent, less what became Lakbay credit.
 * Credit belongs to the traveler and is released through the booking that spends it, so it is counted once.
 * Never below 0.
 */
export function heldAmount(bookingId: string, payments: Payment[], refunds: Refund[], credits: Credit[] = []): number {
  const sent = refunds.filter((r) => r.bookingId === bookingId && r.status === "recorded").reduce((n, r) => n + r.amount + (r.fundCredit ?? 0), 0);
  const credited = credits.filter((c) => c.sourceBookingId === bookingId).reduce((n, c) => n + c.total, 0);
  return Math.max(0, verifiedPaid(payments, bookingId) - sent - credited);
}

/** What cancelling a paid booking for credit gives: money still held for it, less the processing fee. */
export function creditPreview(b: Booking, c: PackageContent, payments: Payment[], refunds: Refund[], credits: Credit[] = []) {
  const paid = heldAmount(b.id, payments, refunds, credits);
  const percent = feePercent(b, c);
  return { paid, percent, credit: refundAfterFee(paid, percent) };
}

/**
 * A refund the admin can send with no GCash number: every peso came by test QR, which PayMongo sends back itself.
 * Live QR refunds are off (see the refund route).
 */
export function payMongoNeedsNoNumber(payments: Payment[], refunds: Refund[]): boolean {
  const money = payments.filter((p) => p.status === "verified" && p.method !== "fund");
  return money.length > 0 && money.every((p) => p.method === "qr" && p.intentId && p.test) && !refunds.some((r) => r.claimLinks?.length);
}

/** Days a Lakbay credit can be used, from the day it is issued. */
export const CREDIT_DAYS = 365;

/** The traveler's credits that can be spent today (money left, not expired), oldest first. */
export function spendableCredits(s: Pick<DbState, "credits">, travelerId: string, now: Date): Credit[] {
  const today = manilaDate(now);
  return (s.credits ?? [])
    .filter((c) => c.travelerId === travelerId && c.amount > 0 && today <= c.expiresOn)
    .sort((a, b) => a.issuedAt.localeCompare(b.issuedAt) || a.expiresOn.localeCompare(b.expiresOn));
}

/** Lakbay credit the traveler can spend today, in whole pesos. */
export function creditBalance(s: Pick<DbState, "credits">, travelerId: string, now: Date): number {
  return spendableCredits(s, travelerId, now).reduce((n, c) => n + c.amount, 0);
}

/** Why Lakbay can't release this booking's money now (null = it can). The screen and the action share it. */
export function releaseRefusal(s: DbState, bookingId: string, now: Date): string | null {
  const b = s.bookings.find((x) => x.id === bookingId);
  const pkg = b && s.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (b.release) return "This booking's money was already released.";
  if (s.organizers.find((o) => o.userId === pkg.organizerId)?.suspended) return "The organizer is suspended, so the money stays with Lakbay.";
  if (b.status !== "confirmed" && b.status !== "completed" && b.status !== "cancelled") return "Nothing to release on this booking.";
  if (s.refunds.some((r) => r.bookingId === b.id && (isOpenRefund(r)))) return "A refund is open on this booking.";
  // The decision may send some of it back: nothing leaves Lakbay until it is made.
  if (s.payments.some((p) => p.bookingId === b.id && p.lateReview && !p.lateReview.reviewedAt))
    return "A late payment on this booking is waiting for Lakbay's review. Decide it under Refunds first.";
  if (b.status === "confirmed" && verifiedPaid(s.payments, b.id) < bookingTotal(b)) return "The booking is not fully paid yet.";
  if (b.dateChange?.status === "open") return "The traveler has new dates to answer.";
  if (heldAmount(b.id, s.payments, s.refunds, s.credits) <= 0) return "Lakbay holds no money for this booking.";
  const date = releaseDate(b, pkg.content);
  if (now.getTime() <= endOfDay(date).getTime()) return `Release opens after ${date}.`;
  return null;
}

/** Stored as the ticket's file name when the organizer sent the ticket outside Lakbay. Not a file name on purpose (no extension). */
export const SELF_SENT_TICKET = "Sent by the organizer";

/**
 * Why this organizer can't send a transport ticket for this booking (null = they can).
 * The screen, the action and the /api/ticket route share it. A ticket needs the whole price paid.
 */
export function ticketRefusal(s: DbState, bookingId: string, organizerId: string): string | null {
  const b = s.bookings.find((x) => x.id === bookingId);
  const pkg = b && s.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (pkg.organizerId !== organizerId) return "Only this trip's organizer can send its tickets.";
  if (b.status !== "confirmed" && b.status !== "completed") return "Only a confirmed booking can get a ticket.";
  if (b.paymentStatus !== "fully_paid") return "Ticket needs full payment.";
  return null;
}

export function canRelease(s: DbState, bookingId: string, now: Date): boolean {
  return releaseRefusal(s, bookingId, now) === null;
}

export type LatePolicy =
  | { kind: "eligible"; amount: number; fee: number; percent: number; deadline: string | null }
  | { kind: "closed"; deadline: string | null }
  | { kind: "non_refundable" };

export interface LateReviewView {
  /** The payment was verified on or after the trip's start day (Manila). */
  late: boolean;
  /** Lakbay was late: the receipt was sent before the start day. Traveler paid late: sent on or after it. */
  cause: "lakbay_late" | "traveler_late";
  submittedAt: string;
  verifiedAt: string;
  startDate: string;
  /** When the booking's own refund terms were judged: the submission for Lakbay's delay, the verification for the traveler's. */
  judgedAt: string;
  policy: LatePolicy;
  /** Plain-English pieces for the screens. */
  causeText: string;
  policyText: string;
  /** Each payment of the review judged on its own cause and submission time. */
  items: { paymentId: string; amount: number; cause: "lakbay_late" | "traveler_late"; submittedAt: string; verifiedAt: string; policy: LatePolicy; causeText: string; policyText: string }[];
}

/**
 * Reads a payment verified after departure. The booking's own stored terms are judged when the traveler
 * submitted it if Lakbay was late, and when it was verified if the traveler paid late. An open window that
 * is not non-refundable gives the payment minus the processing fee; otherwise the policy suggests no refund.
 * `verifiedAt` defaults to the payment's decision time.
 */
export function lateReview(b: Booking, c: PackageContent, p: Payment, verifiedAt?: Date): LateReviewView {
  const amount = p.amount;
  const verified = verifiedAt ?? new Date(p.decidedAt ?? p.submittedAt);
  const submitted = new Date(p.submittedAt);
  const startDate = c.startDate;
  const start = startOfDay(startDate).getTime();
  const late = !!startDate && verified.getTime() >= start;
  const cause = submitted.getTime() < start ? "lakbay_late" : "traveler_late";
  const judged = cause === "lakbay_late" ? submitted : verified;
  const e = bookingRefundEligibility(b, c, judged);
  const percent = feePercent(b, c);
  const policy: LatePolicy =
    e.kind === "eligible"
      ? { kind: "eligible", amount: refundAfterFee(amount, percent), fee: amount - refundAfterFee(amount, percent), percent, deadline: e.deadline }
      : e.kind === "closed"
        ? { kind: "closed", deadline: e.deadline }
        : { kind: "non_refundable" };
  const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;
  const causeText =
    cause === "lakbay_late"
      ? "The traveler sent this payment before the trip started. Lakbay checked it after departure."
      : "The traveler sent this payment on or after the day the trip started.";
  const policyText =
    policy.kind === "eligible"
      ? `The agency's refund policy was still open, so it gives ${peso(policy.amount)} back (${peso(amount)} paid minus a ${peso(policy.fee)} processing fee).`
      : policy.kind === "closed"
        ? "The agency's refund window had already closed, so the policy gives no refund."
        : "The agency's policy is non-refundable, so it gives no refund.";
  return { late, cause, submittedAt: p.submittedAt, verifiedAt: verified.toISOString(), startDate, judgedAt: judged.toISOString(), policy, causeText, policyText, items: [{ paymentId: p.id, amount, cause, submittedAt: p.submittedAt, verifiedAt: verified.toISOString(), policy, causeText, policyText }] };
}

/**
 * Every payment on one booking that is under the same late-payment review (all waiting, or all decided together),
 * earliest first, with the total they cover. One decision settles them all.
 */
export function lateGroup(payments: Payment[], paymentId: string): { head: Payment; all: Payment[]; total: number } | null {
  const p = payments.find((x) => x.id === paymentId);
  if (!p?.lateReview) return null;
  const all = payments
    .filter((x) => x.bookingId === p.bookingId && x.lateReview && x.lateReview.reviewedAt === p.lateReview!.reviewedAt)
    .sort((a, b) => (a.decidedAt ?? "").localeCompare(b.decidedAt ?? ""));
  return { head: all[0], all, total: all.reduce((n, x) => n + x.amount, 0) };
}

/**
 * The review of a group of payments (see `lateGroup`): each is judged by its own cause and submission time, and the
 * refundable amount is the sum of what the policy gives for the ones that are eligible, after fee.
 */
export function lateGroupReview(b: Booking, c: PackageContent, payments: Payment[]): LateReviewView {
  const views = payments.map((p) => lateReview(b, c, p));
  const items = views.flatMap((v) => v.items);
  const eligible = items.filter((i) => i.policy.kind === "eligible");
  const head = views[0];
  if (!eligible.length) return { ...head, items };
  const amount = eligible.reduce((n, i) => n + (i.policy as { amount: number }).amount, 0);
  const fee = eligible.reduce((n, i) => n + (i.policy as { fee: number }).fee, 0);
  const paid = eligible.reduce((n, i) => n + i.amount, 0);
  const percent = (eligible[0].policy as { percent: number }).percent;
  const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;
  const only = eligible.length < items.length ? " Payments sent after the refund window closed are not counted." : "";
  return {
    ...head,
    policy: { kind: "eligible", amount, fee, percent, deadline: null },
    policyText: `The agency's refund policy gives ${peso(amount)} back (${peso(paid)} paid inside the policy minus a ${peso(fee)} processing fee).${only}`,
    items,
  };
}
