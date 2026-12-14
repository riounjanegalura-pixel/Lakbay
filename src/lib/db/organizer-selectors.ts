import { transferCounted } from "./actions";
import { isOpenRefund, heldAmount, releaseRefusal, isOverdue, nowOf, slotsTaken, organizerLate } from "./rules";
import { bookingView, latePaymentsForAdmin, otherBookingsSameTrip, tripView, type BookingView, type TripView } from "./selectors";
import type { DbState, Organizer, Package, Payment, Refund, User } from "./types";

const userOf = (s: DbState, id: string): User =>
  s.users.find((u) => u.id === id) ?? { id, name: "Unknown traveler", email: "", phone: "", role: "traveler" };

export function organizerProfile(s: DbState, organizerId: string): Organizer | null {
  return s.organizers.find((o) => o.userId === organizerId) ?? null;
}

function ownedPackages(s: DbState, organizerId: string): Package[] {
  return s.packages.filter((p) => p.organizerId === organizerId);
}
function ownedBookingIds(s: DbState, organizerId: string): Set<string> {
  const ids = new Set(ownedPackages(s, organizerId).map((p) => p.id));
  return new Set(s.bookings.filter((b) => ids.has(b.packageId)).map((b) => b.id));
}

export interface RequestRow {
  view: BookingView;
  traveler: User;
  /** A joiner change to approve or decline, or an overdue balance the organizer may cancel for. */
  kind: "swap" | "overdue";
  /** The same account holds another booking on this trip. */
  samePerson: boolean;
}

/**
 * What a joiner's booking needs from the organizer: a joiner change to answer, or an overdue balance.
 * Bookings need no approval: a new booking only waits for its payment. Joiner changes first, then overdue, oldest first.
 */
export function organizerRequests(s: DbState, organizerId: string): RequestRow[] {
  const mine = ownedBookingIds(s, organizerId);
  return s.bookings
    .filter((b) => mine.has(b.id))
    .map((b) => bookingView(s, b.id))
    .filter((v): v is BookingView => v !== null)
    .flatMap((view): RequestRow[] => {
      const kind = view.booking.swap && view.booking.status === "confirmed" ? "swap" : view.overdue ? "overdue" : null;
      return kind ? [{ view, kind, traveler: userOf(s, view.booking.travelerId), samePerson: otherBookingsSameTrip(s, view.booking.id).length > 0 }] : [];
    })
    .sort((a, b) => (a.kind === b.kind ? a.view.booking.createdAt.localeCompare(b.view.booking.createdAt) : a.kind === "swap" ? -1 : 1));
}

export interface ReceiptRow {
  payment: Payment;
  view: BookingView;
  traveler: User;
}

/** Every receipt waiting for Lakbay to check, oldest first. */
export function adminReceipts(s: DbState): ReceiptRow[] {
  return s.payments
    .filter((p) => p.status === "submitted")
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .map((payment) => ({ payment, view: bookingView(s, payment.bookingId) }))
    .filter((r): r is { payment: Payment; view: BookingView } => r.view !== null)
    .map((r) => ({ ...r, traveler: userOf(s, r.view.booking.travelerId) }));
}

/** Rejected receipts whose booking has closed: if the money did arrive, Lakbay still owes it back. Newest first. */
export function closedRejectedReceipts(s: DbState): ReceiptRow[] {
  return s.payments
    .filter((p) => p.status === "rejected" && (p.method === "gcash" || p.method === "bank") && !transferCounted(s.payments, p))
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
    .map((payment) => ({ payment, view: bookingView(s, payment.bookingId) }))
    .filter((r): r is { payment: Payment; view: BookingView } => r.view !== null && ["expired", "cancelled", "declined"].includes(r.view.booking.status))
    .map((r) => ({ ...r, traveler: userOf(s, r.view.booking.travelerId) }));
}

/** Bookings Lakbay holds money for (releasable first), and the ones already released. */
export function payoutRows(s: DbState, now: Date) {
  const views = s.bookings.map((b) => bookingView(s, b.id)).filter((v): v is BookingView => v !== null);
  const held = views
    .filter((v) => !v.booking.release && ["confirmed", "completed", "cancelled"].includes(v.booking.status))
    .map((view) => ({ view, amount: heldAmount(view.booking.id, s.payments, s.refunds, s.travelFunds), refusal: releaseRefusal(s, view.booking.id, now) }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => Number(!!a.refusal) - Number(!!b.refusal));
  return { held, released: views.filter((v) => v.booking.release) };
}

export function organizerReceipts(s: DbState, organizerId: string): ReceiptRow[] {
  const mine = ownedBookingIds(s, organizerId);
  return s.payments
    .filter((p) => p.status === "submitted" && mine.has(p.bookingId))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .map((payment) => ({ payment, view: bookingView(s, payment.bookingId) }))
    .filter((r): r is { payment: Payment; view: BookingView } => r.view !== null)
    .map((r) => ({ ...r, traveler: userOf(s, r.view.booking.travelerId) }));
}

/** The latest receipts Lakbay has decided on, newest first. Travel fund payments have no receipt. */
export function organizerCheckedReceipts(s: DbState, organizerId: string, limit = 8): ReceiptRow[] {
  const mine = ownedBookingIds(s, organizerId);
  return s.payments
    .filter((p) => p.status !== "submitted" && p.method !== "fund" && mine.has(p.bookingId))
    .sort((a, b) => (b.decidedAt ?? b.submittedAt).localeCompare(a.decidedAt ?? a.submittedAt))
    .slice(0, limit)
    .map((payment) => ({ payment, view: bookingView(s, payment.bookingId) }))
    .filter((r): r is { payment: Payment; view: BookingView } => r.view !== null)
    .map((r) => ({ ...r, traveler: userOf(s, r.view.booking.travelerId) }));
}

export interface RefundRow {
  refund: Refund;
  view: BookingView;
  traveler: User;
  /** Verified money currently held for this booking. */
  paid: number;
}

/** What Lakbay can see: refunds past the organizer's step, and the closed ones. */
export function adminRefunds(s: DbState): { open: RefundRow[]; closed: RefundRow[] } {
  const all = s.organizers.map((o) => organizerRefunds(s, o.userId));
  const now = nowOf(s);
  // A request the organizer sat on for 3 days is Lakbay's to answer too.
  const open = all.flatMap((x) => x.open).filter((r) => r.refund.status !== "requested" || organizerLate(r.refund, now));
  // Ones waiting for approval first, then oldest first.
  open.sort((a, b) => Number(a.refund.status === "approved") - Number(b.refund.status === "approved") || a.refund.requestedAt.localeCompare(b.refund.requestedAt));
  return { open, closed: all.flatMap((x) => x.closed) };
}

/**
 * Lakbay's refund work: open refunds it must approve or send, plus late payments waiting for a decision.
 * The overview tile, its orange button and the nav badge all count this.
 */
export function adminRefundWork(s: DbState): { refunds: number; late: number; count: number; oldest: string | null } {
  const rows = adminRefunds(s).open.filter((r) => r.refund.status === "organizer_approved" || !r.view.booking.release);
  const late = latePaymentsForAdmin(s).waiting;
  const oldest = [...rows.map((r) => r.refund.requestedAt), ...late.map((r) => r.payment.decidedAt ?? r.payment.submittedAt)].sort()[0] ?? null;
  return { refunds: rows.length, late: late.length, count: rows.length + late.length, oldest };
}

/** Refunds waiting on the organizer: to approve, or to send after they were paid out. */
export function organizerRefundTurns(rows: RefundRow[]): RefundRow[] {
  return rows.filter((r) => r.refund.status === "requested" || (r.refund.status === "approved" && r.view.booking.release));
}

/** `open` = needs the organizer (still on its way). `closed` = rejected or recorded. */
export function organizerRefunds(s: DbState, organizerId: string): { open: RefundRow[]; closed: RefundRow[] } {
  const mine = ownedBookingIds(s, organizerId);
  const rows = s.refunds
    .filter((r) => mine.has(r.bookingId))
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    .map((refund) => ({ refund, view: bookingView(s, refund.bookingId) }))
    .filter((r): r is { refund: Refund; view: BookingView } => r.view !== null)
    .map((r) => ({
      ...r,
      traveler: userOf(s, r.view.booking.travelerId),
      paid: r.view.paid,
    }));
  return {
    open: rows.filter((r) => isOpenRefund(r.refund)),
    closed: rows.filter((r) => r.refund.status === "rejected" || r.refund.status === "recorded"),
  };
}

export interface OverdueRow {
  view: BookingView;
  traveler: User;
}

export function organizerOverdue(s: DbState, organizerId: string): OverdueRow[] {
  const mine = ownedBookingIds(s, organizerId);
  const now = nowOf(s);
  return s.bookings
    .filter((b) => mine.has(b.id) && isOverdue(b, s.payments.filter((p) => p.bookingId === b.id), now))
    .map((b) => bookingView(s, b.id))
    .filter((v): v is BookingView => v !== null)
    .map((view) => ({ view, traveler: userOf(s, view.booking.travelerId) }));
}

export interface PackageRow {
  pkg: Package;
  trip: TripView;
  /** Seats taken: bookings with money in (see holdsSeats). */
  taken: number;
  /** Joiner changes waiting for the organizer's answer. */
  swaps: number;
}

export function organizerPackages(s: DbState, organizerId: string): PackageRow[] {
  return ownedPackages(s, organizerId)
    .map((pkg) => ({ pkg, trip: tripView(s, pkg.id) }))
    .filter((r): r is { pkg: Package; trip: TripView } => r.trip !== null)
    .map(({ pkg, trip }) => ({
      pkg,
      trip,
      taken: slotsTaken(s.bookings, s.payments, pkg.id),
      swaps: s.bookings.filter((b) => b.packageId === pkg.id && b.status === "confirmed" && b.swap).length,
    }))
    .sort((a, b) => (b.pkg.createdAt ?? "").localeCompare(a.pkg.createdAt ?? ""));
}

export interface Joiner {
  view: BookingView;
  traveler: User;
}

/** Everyone holding or having held seats on a departure (excludes declined/expired/cancelled). */
export function departureJoiners(s: DbState, packageId: string): Joiner[] {
  return s.bookings
    .filter((b) => b.packageId === packageId && ["awaiting_payment", "confirmed", "completed"].includes(b.status))
    .map((b) => bookingView(s, b.id))
    .filter((v): v is BookingView => v !== null)
    .map((view) => ({ view, traveler: userOf(s, view.booking.travelerId) }));
}

export interface OrganizerOverview {
  organizer: Organizer;
  counts: { requests: number; receipts: number; refunds: number; overdue: number };
  upcoming: PackageRow[];
  drafts: number;
  inReview: number;
}

export function organizerOverview(s: DbState, organizerId: string): OrganizerOverview | null {
  const organizer = organizerProfile(s, organizerId);
  if (!organizer) return null;
  const pkgs = organizerPackages(s, organizerId);
  return {
    organizer,
    counts: {
      requests: organizerRequests(s, organizerId).length,
      receipts: organizerReceipts(s, organizerId).length,
      refunds: organizerRefunds(s, organizerId).open.length,
      overdue: organizerOverdue(s, organizerId).length,
    },
    upcoming: pkgs.filter((p) => p.pkg.status === "published"),
    drafts: pkgs.filter((p) => p.pkg.status === "draft" || p.pkg.status === "rejected").length,
    inReview: pkgs.filter((p) => p.pkg.status === "pending_review" || p.pkg.pendingEdit).length,
  };
}
