import { tripDays } from "../format";
import {
  bookingBalance,
  bookingDown,
  bookingTotal,
  graceEndsAt,
  isOverdue,
  nextRequiredPayment,
  minimumStatus,
  nowOf,
  slotsLeft,
  seatShortfall,
  verifiedPaid,
  canOrganizerCancelOverdue,
  isOpenRefund,
  refundSender,
  canAnswerDateChange,
  manilaDate,
  startOfDay,
  lateGroupReview,
  lateGroup,
  type LateReviewView,
} from "./rules";
import type { Booking, DateChange, DbState, Organizer, Package, Payment, Refund, RefundStatus, Review, Credit, User } from "./types";

export function currentUser(s: DbState): User | null {
  return s.users.find((u) => u.id === s.sessionUserId) ?? null;
}

export interface TripView {
  pkg: Package;
  c: Package["content"];
  organizer: Organizer;
  organizerUser: User;
  slotsLeft: number;
  isFull: boolean;
  days: number;
  pricePerDay: number;
  rating: number | null;
  reviewCount: number;
  /** An edit is waiting for admin; the public version is unchanged. */
  hasPendingEdit: boolean;
  /** Fewest joiners needed for the trip to go ahead, or null if there is none. */
  minSlots: number | null;
  /** Paid joiners, the ones that count toward the minimum. */
  joined: number;
  /** True when there is no minimum, or the minimum is met. */
  minReached: boolean;
  /** How many more joiners are needed to reach the minimum. */
  needed: number;
}

export function tripView(s: DbState, packageId: string): TripView | null {
  const pkg = s.packages.find((p) => p.id === packageId);
  if (!pkg) return null;
  const organizer = s.organizers.find((o) => o.userId === pkg.organizerId);
  const organizerUser = s.users.find((u) => u.id === pkg.organizerId);
  if (!organizer || !organizerUser) return null;
  const c = pkg.content;
  const left = slotsLeft(pkg, s.bookings, s.payments);
  const days = tripDays(c.startDate, c.endDate);
  const { rating, count } = organizerRating(s, pkg.organizerId);
  const min = minimumStatus(pkg, s.bookings, s.payments);
  return {
    pkg,
    c,
    organizer,
    organizerUser,
    slotsLeft: left,
    isFull: left === 0,
    days,
    pricePerDay: Math.round(c.pricePerSeat / days),
    rating,
    reviewCount: count,
    hasPendingEdit: pkg.pendingEdit !== null,
    minSlots: min.min,
    joined: min.taken,
    minReached: min.reached,
    needed: min.needed,
  };
}

export function organizerRating(s: DbState, organizerId: string): { rating: number | null; count: number } {
  const ids = new Set(s.packages.filter((p) => p.organizerId === organizerId).map((p) => p.id));
  const rs: Review[] = s.reviews.filter((r) => ids.has(r.packageId));
  if (rs.length === 0) return { rating: null, count: 0 };
  return { rating: rs.reduce((n, r) => n + r.rating, 0) / rs.length, count: rs.length };
}

/** Published trips that have not started yet. */
export function publishedTrips(s: DbState): TripView[] {
  const now = nowOf(s);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
  return s.packages
    .filter((p) => p.status === "published" && p.content.startDate > today)
    .map((p) => tripView(s, p.id))
    .filter((v): v is TripView => v !== null && !v.organizer.suspended)
    .sort((a, b) => a.c.startDate.localeCompare(b.c.startDate));
}

export type NextActionKind =
  | "pay"
  | "trip_full"
  | "reupload"
  | "wait_verify"
  | "pay_balance"
  | "ready"
  | "review"
  | "reviewed"
  | "refund_pending"
  | "respond_dates"
  | "suspended"
  | "find_trip";

export interface NextAction {
  kind: NextActionKind;
  /** Who has to act: the traveler, the organizer, or nobody. */
  waitingOn: "traveler" | "organizer" | "lakbay" | "none";
  label: string;
  detail: string;
  href?: string;
  deadline?: string;
}

export interface BookingView {
  booking: Booking;
  trip: TripView;
  payments: Payment[];
  refunds: Refund[];
  /** The organizer moved the trip dates; set once, with its status. */
  dateChange: DateChange | null;
  /** When the slot hold runs out, or null when there is none or it is paused for a date change answer. Show this, not `booking.holdExpiresAt`. */
  holdDeadline: string | null;
  /** Status of the refund that is still open (requested, or approved and not yet sent), else null. */
  openRefund: RefundStatus | null;
  total: number;
  down: number;
  balance: number;
  paid: number;
  /** What is still owed. 0 once the traveler gave up the seat: nothing more is due. */
  remaining: number;
  /** The traveler gave up a paid seat that had no refund: money was paid and stays with the organizer, no refund is coming. */
  seatGivenUp: boolean;
  /** If the dates changed: cancelling now still refunds what was paid. */
  dateRefund: boolean;
  /** The Lakbay credit this booking's money went into, if any. */
  credit: Credit | null;
  /** The organizer is suspended and the trip has not started: the traveler may wait, or leave with a full refund. */
  organizerSuspended: boolean;
  overdue: boolean;
  /** Organizer may cancel this overdue booking now (after the 3-day grace). */
  graceEndsAt: string | null;
  organizerMayCancelOverdue: boolean;
  nextRequired: { kind: "full" | "down" | "balance"; amount: number } | null;
  /** Unpaid and no longer fits: the free seats left (fewer than the booking needs), else null. Nothing should be paid then. */
  seatRoom: number | null;
  /** A payment verified after departure waits for Lakbay's decision: nothing is asked of anyone else meanwhile. */
  lateReviewWaiting: boolean;
  nextAction: NextAction;
  canTravelerCancel: boolean;
  reviewed: boolean;
}

export function bookingView(s: DbState, bookingId: string): BookingView | null {
  const booking = s.bookings.find((b) => b.id === bookingId);
  if (!booking) return null;
  const trip = tripView(s, booking.packageId);
  if (!trip) return null;
  const now = nowOf(s);
  const payments = s.payments
    .filter((p) => p.bookingId === booking.id)
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  const refunds = s.refunds.filter((r) => r.bookingId === booking.id);
  const total = bookingTotal(booking);
  const paid = verifiedPaid(payments, booking.id);
  const organizerSuspended =
    !!trip.organizer.suspended &&
    (booking.status === "awaiting_payment" || booking.status === "confirmed") &&
    trip.pkg.status === "published" &&
    now.getTime() < startOfDay(trip.c.startDate).getTime();
  // Nobody is chased for a balance while the organizer is suspended.
  const overdue = !organizerSuspended && isOverdue(booking, payments, now);
  const hasOpenRefund = refunds.some((r) => isOpenRefund(r));
  // Answerable only until the new start day, even before reconcile marks the change lapsed.
  const dateOpen = canAnswerDateChange(booking, now) && (booking.status === "awaiting_payment" || booking.status === "confirmed");
  // Money verified after departure waits for Lakbay's decision: nothing more is asked of the traveler until then.
  const lateReviewWaiting = payments.some((p) => p.lateReview && !p.lateReview.reviewedAt);
  const nextRequired = hasOpenRefund || dateOpen || lateReviewWaiting ? null : nextRequiredPayment(booking, payments);
  const reviewed = s.reviews.some((r) => r.bookingId === booking.id);
  // Cancelled by the traveler with money paid and no refund: given up outright, or after a date change.
  const seatGivenUp =
    booking.status === "cancelled" && (booking.cancelKind === "traveler" || booking.cancelKind === "dates") &&
    paid > 0 &&
    refunds.every((r) => r.status === "rejected") &&
    !s.credits?.some((f) => f.sourceBookingId === booking.id);

  // Declining new dates always brings back what was paid.
  const dateRefund = true;

  const hasSubmitted = payments.some((p) => p.status === "submitted");
  const canTravelerCancel =
    booking.status === "awaiting_payment" && !hasSubmitted && verifiedPaid(payments.filter((p) => p.method !== "fund"), booking.id) === 0;

  const base = `/bookings/${booking.id}`;
  const seatRoom = seatShortfall(trip.pkg, booking, s.bookings, s.payments);
  const openRefund = refunds.some((r) => isOpenRefund(r));

  let nextAction: NextAction;
  if (dateOpen && !openRefund) {
    nextAction = {
      kind: "respond_dates",
      waitingOn: "traveler",
      label: "The trip dates changed",
      detail: paid > 0 && dateRefund ? "Accept the new dates, or cancel for a full refund." : "Accept the new dates, or cancel your booking.",
      href: base,
    };
  } else if (openRefund) {
    const rf = refunds.find(isOpenRefund)!;
    const byOrganizer = refundSender(booking) === "organizer";
    const needsNumber = !booking.refundGcash && rf.amount > 0;
    nextAction = {
      kind: "refund_pending",
      waitingOn: needsNumber ? "traveler" : byOrganizer ? "organizer" : "lakbay",
      label: needsNumber ? "Choose how to get your money back" : "Refund on its way",
      detail: needsNumber
        ? byOrganizer
          ? `₱${rf.amount.toLocaleString("en-PH")} is owed back to you. Add your GCash number so the organizer can send it.`
          : `₱${rf.amount.toLocaleString("en-PH")} is owed back to you. Take it as Lakbay credit now, or add your GCash number for cash.`
        : `${byOrganizer ? "The organizer" : "Lakbay"} sends the money to your GCash and records the reference number.`,
      href: base,
    };
  } else if ((booking.status === "awaiting_payment" || booking.status === "confirmed") && lateReviewWaiting) {
    nextAction = {
      kind: "wait_verify",
      waitingOn: "lakbay",
      label: "Lakbay is reviewing a payment",
      detail: "It was checked after the trip started. Lakbay will post the decision and the reason on this page. No refund is promised.",
    };
  } else
  switch (booking.status) {
    case "awaiting_payment":
      if (hasSubmitted) {
        nextAction = {
          kind: "wait_verify",
          waitingOn: "lakbay",
          label: "Receipt is being checked",
          detail: "Lakbay will verify your payment. Your slots stay held.",
        };
      } else if (seatRoom !== null) {
        nextAction = {
          kind: "trip_full",
          waitingOn: "traveler",
          label: seatRoom === 0 ? "This trip is full" : `Only ${seatRoom} slot${seatRoom === 1 ? "" : "s"} left`,
          detail: `Other joiners paid first, so your booking for ${booking.seats} can't be paid. Don't send any money. If you already did, upload the receipt and Lakbay refunds all of it once it is checked.`,
          href: `${base}/pay`,
        };
      } else if (booking.paymentStatus === "receipt_rejected") {
        nextAction = {
          kind: "reupload",
          waitingOn: "traveler",
          label: "Upload a new receipt",
          detail: "Your last receipt was rejected. Upload a corrected one before your hold ends.",
          href: `${base}/pay`,
          deadline: booking.holdExpiresAt ?? undefined,
        };
      } else {
        nextAction = {
          kind: "pay",
          waitingOn: "traveler",
          label: "Pay for your trip",
          detail: "Pay within 24 hours to take your seats. Scan the QR code, or send the amount and upload the receipt.",
          href: `${base}/pay`,
          deadline: booking.holdExpiresAt ?? undefined,
        };
      }
      break;
    case "confirmed":
      if (hasSubmitted) {
        nextAction = { kind: "wait_verify", waitingOn: "lakbay", label: "Receipt is being checked", detail: "Lakbay will verify your payment." };
      } else if (nextRequired?.kind === "balance") {
        nextAction = {
          kind: "pay_balance",
          waitingOn: "traveler",
          label: overdue ? "Balance is overdue" : "Pay your balance",
          detail: overdue ? "Pay now to keep your seat." : "Pay the balance by the due date.",
          href: `${base}/pay`,
          deadline: `${booking.balanceDueDate}T23:59:59+08:00`,
        };
      } else {
        nextAction = { kind: "ready", waitingOn: "none", label: "You're set", detail: "See the group page for announcements and the itinerary.", href: `${base}/group` };
      }
      break;
    case "completed":
      nextAction = reviewed
        ? { kind: "reviewed", waitingOn: "none", label: "Thanks for your review", detail: "" }
        : { kind: "review", waitingOn: "traveler", label: "Review this trip", detail: "Tell future joiners how it went.", href: `${base}/review` };
      break;
    default:
      nextAction = { kind: "find_trip", waitingOn: "none", label: "Find another trip", detail: "", href: "/trips" };
  }

  if (organizerSuspended && nextAction.kind !== "refund_pending")
    nextAction = {
      kind: "suspended",
      waitingOn: "lakbay",
      label: "Organizer suspended",
      detail: "Wait for the suspension to be lifted, or cancel and get back everything you paid.",
      href: base,
    };

  return {
    organizerSuspended,
    booking,
    trip,
    payments,
    refunds,
    dateChange: booking.dateChange ?? null,
    holdDeadline: dateOpen ? null : booking.holdExpiresAt,
    openRefund: refunds.find((r) => isOpenRefund(r))?.status ?? null,
    total,
    down: bookingDown(booking),
    balance: bookingBalance(booking),
    paid,
    remaining: seatGivenUp ? 0 : Math.max(0, total - paid),
    seatGivenUp,
    dateRefund,
    credit: s.credits?.find((f) => f.sourceBookingId === booking.id) ?? null,
    overdue,
    graceEndsAt: overdue ? graceEndsAt(booking).toISOString() : null,
    organizerMayCancelOverdue: canOrganizerCancelOverdue(booking, payments, now),
    nextRequired,
    seatRoom,
    lateReviewWaiting,
    nextAction,
    canTravelerCancel,
    reviewed,
  };
}

export type BookingTab = "pending" | "upcoming" | "past" | "cancelled";

export function bookingTab(b: Booking): BookingTab {
  if (b.status === "awaiting_payment") return "pending";
  if (b.status === "confirmed") return "upcoming";
  if (b.status === "completed") return "past";
  return "cancelled"; // cancelled, declined, expired
}

export function travelerBookings(s: DbState, userId: string): BookingView[] {
  return s.bookings
    .filter((b) => b.travelerId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) => bookingView(s, b.id))
    .filter((v): v is BookingView => v !== null);
}

/**
 * Traveler search over destination, meeting point, trip name and organizer. Every word typed must
 * appear somewhere, in any order, so "balagtas bulacan" finds "Petron, Balagtas, Bulacan".
 */
export function matchesTripSearch(t: { c: { name: string; destination: string; meetingPoint: string }; organizer: { brand: string } }, query: string): boolean {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const text = [t.c.name, t.c.destination, t.c.meetingPoint, t.organizer.brand].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}

/** The refund GCash number the traveler typed on their newest booking that has one. */
export function lastRefundGcash(s: DbState, travelerId: string): string | undefined {
  return s.bookings
    .filter((b) => b.travelerId === travelerId && b.refundGcash)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1)?.refundGcash;
}

/** Days after one trip ends in which another's start still counts as too close. */
export const CLOSE_TRIP_DAYS = 3;

const isActive = (b: Booking) => b.status === "awaiting_payment" || b.status === "confirmed";

/** The traveler's other booked trips that overlap this one, or where one starts within 3 days of the other ending. */
export function closeTrips(s: DbState, travelerId: string, packageId: string): TripView[] {
  const target = s.packages.find((p) => p.id === packageId)?.content;
  if (!target) return [];
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
  const ids = new Set(s.bookings.filter((b) => b.travelerId === travelerId && b.packageId !== packageId && isActive(b)).map((b) => b.packageId));
  return [...ids].flatMap((id) => {
    const t = tripView(s, id);
    const close = t && day(t.c.startDate) - day(target.endDate) <= CLOSE_TRIP_DAYS && day(target.startDate) - day(t.c.endDate) <= CLOSE_TRIP_DAYS;
    return close ? [t] : [];
  });
}

/** The traveler's Lakbay credit, newest first, with what each was made from and what happened to it. */
export function creditHistory(s: DbState, travelerId: string, now: Date): { credit: Credit; tripName: string | null; expired: boolean; spent: { bookingId: string; tripName: string | null; amount: number; at: string; returned: boolean }[] }[] {
  const today = manilaDate(now);
  const tripOf = (bookingId: string) => {
    const b = s.bookings.find((x) => x.id === bookingId);
    return (b && s.packages.find((p) => p.id === b.packageId)?.content.name) ?? null;
  };
  return (s.credits ?? [])
    .filter((c) => c.travelerId === travelerId)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
    .map((credit) => ({
      credit,
      tripName: tripOf(credit.sourceBookingId),
      expired: credit.expiresOn < today,
      spent: s.payments
        .filter((p) => p.method === "fund" && p.fundId === credit.id)
        .map((p) => ({ bookingId: p.bookingId, tripName: tripOf(p.bookingId), amount: p.amount, at: p.submittedAt, returned: p.status === "rejected" })),
    }));
}

export interface LatePaymentRow {
  payment: Payment;
  booking: Booking;
  view: BookingView;
  review: LateReviewView;
}

/** Payments verified after departure: those waiting for an admin decision, and those decided (newest first). */
export function latePaymentsForAdmin(s: DbState): { waiting: LatePaymentRow[]; decided: LatePaymentRow[] } {
  const rows: LatePaymentRow[] = [];
  for (const payment of s.payments) {
    if (!payment.lateReview) continue;
    const booking = s.bookings.find((b) => b.id === payment.bookingId);
    const pkg = booking && s.packages.find((p) => p.id === booking.packageId);
    const view = booking && bookingView(s, booking.id);
    if (!booking || !pkg || !view) continue;
    const g = lateGroup(s.payments, payment.id)!;
    if (g.head.id !== payment.id) continue; // one row per decision, led by the earliest payment
    rows.push({ payment, booking, view, review: lateGroupReview(booking, pkg.content, g.all) });
  }
  const by = (k: "decidedAt") => (a: LatePaymentRow, b: LatePaymentRow) => (a.payment[k] ?? "").localeCompare(b.payment[k] ?? "");
  const waiting = rows.filter((r) => !r.payment.lateReview!.reviewedAt).sort(by("decidedAt"));
  const decided = rows.filter((r) => r.payment.lateReview!.reviewedAt).sort((a, b) => b.payment.lateReview!.reviewedAt!.localeCompare(a.payment.lateReview!.reviewedAt!));
  return { waiting, decided };
}
