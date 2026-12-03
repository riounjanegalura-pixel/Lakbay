import { isOverdue, nowOf, slotsTaken } from "./rules";
import { bookingView, tripView, type BookingView, type TripView } from "./selectors";
import type { DbState, Organizer, Package, Payment, Refund, User } from "./types";

/** A walk-in has no account: stand in with the first joiner's name and the phone the organizer typed. */
const walkInUser = (s: DbState, id: string): User | undefined => {
  const b = s.bookings.find((x) => x.travelerId === id && x.walkIn);
  return b?.walkIn ? { id, name: b.travelerNames[0], email: "", phone: b.walkIn.phone, role: "traveler" } : undefined;
};

const userOf = (s: DbState, id: string): User =>
  s.users.find((u) => u.id === id) ?? walkInUser(s, id) ?? { id, name: "Unknown traveler", email: "", phone: "", role: "traveler" };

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
  /** Slots left on the trip right now (this request's seats are already held). */
  slotsLeft: number;
}

/** Pending requests, soonest hold expiry first. */
export function organizerRequests(s: DbState, organizerId: string): RequestRow[] {
  const mine = ownedBookingIds(s, organizerId);
  return s.bookings
    .filter((b) => mine.has(b.id) && b.status === "pending")
    .map((b) => bookingView(s, b.id))
    .filter((v): v is BookingView => v !== null)
    // Soonest running deadline first; holds paused for a date change answer go last.
    .sort((a, b) => (a.holdDeadline ?? "~").localeCompare(b.holdDeadline ?? "~"))
    .map((view) => ({ view, traveler: userOf(s, view.booking.travelerId), slotsLeft: view.trip.slotsLeft }));
}

export interface ReceiptRow {
  payment: Payment;
  view: BookingView;
  traveler: User;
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

export interface RefundRow {
  refund: Refund;
  view: BookingView;
  traveler: User;
  /** Verified money currently held for this booking. */
  paid: number;
  /** The most this refund can be: paid less the booking's other approved and recorded refunds (the cap approveRefund enforces). */
  left: number;
}

function leftToRefund(s: DbState, refund: Refund, paid: number): number {
  const committed = s.refunds
    .filter((x) => x.bookingId === refund.bookingId && x.id !== refund.id && (x.status === "approved" || x.status === "recorded"))
    .reduce((n, x) => n + x.amount, 0);
  return Math.max(0, paid - committed);
}

/** `open` = needs the organizer (requested, or approved and not yet recorded). `closed` = rejected or recorded. */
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
      left: leftToRefund(s, r.refund, r.view.paid),
    }));
  return {
    open: rows.filter((r) => r.refund.status === "requested" || r.refund.status === "approved"),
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
  /** Seats held by pending, awaiting payment, confirmed or completed bookings. */
  taken: number;
  pendingRequests: number;
}

export function organizerPackages(s: DbState, organizerId: string): PackageRow[] {
  return ownedPackages(s, organizerId)
    .map((pkg) => ({ pkg, trip: tripView(s, pkg.id) }))
    .filter((r): r is { pkg: Package; trip: TripView } => r.trip !== null)
    .map(({ pkg, trip }) => ({
      pkg,
      trip,
      taken: slotsTaken(s.bookings, pkg.id),
      pendingRequests: s.bookings.filter((b) => b.packageId === pkg.id && b.status === "pending").length,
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
    .filter((b) => b.packageId === packageId && ["pending", "awaiting_payment", "confirmed", "completed"].includes(b.status))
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
