import {
  HOLD_MS,
  MAX_SEATS,
  bookingBalance,
  bookingTotal,
  derivePaymentStatus,
  endOfDay,
  daysUntil,
  datesChanged,
  isOverdue,
  MIN_ALERT_DAYS,
  nextRequiredPayment,
  nowOf,
  bookingRefundEligibility,
  dateChangeRefundable,
  refundTermsOf,
  validRefundDays,
  slotsLeft,
  startOfDay,
  verifiedPaid,
  canOrganizerCancelOverdue,
  canReschedule,
  canAnswerDateChange,
  holdPaused,
  manilaDate,
  missingForPublish,
  needsApproval,
  slotsTaken,
} from "./rules";
import {
  RuleError,
  type Booking,
  type DbState,
  type EmergencyContact,
  type Package,
  type PackageContent,
  type Payment,
  type PaymentMethod,
  type PaymentPlan,
  type Report,
  type Role,
  type TimelineKind,
  type User,
} from "./types";

/**
 * Every action is a pure function: (state, input) → new state, or a RuleError.
 * The store runs them; nothing else may change state. This is where slots
 * can't be oversold and where booking/payment status is decided.
 */

function clone(state: DbState): DbState {
  return structuredClone(state);
}

function nextId(s: DbState, prefix: string): string {
  s.seq += 1;
  return `${prefix}_${s.seq}`;
}

function iso(d: Date): string {
  return d.toISOString();
}

/** The stand-in traveler id of a booking the organizer typed in. */
export const WALK_IN = "walkin:";

function notify(s: DbState, userId: string, title: string, body: string, href: string, now: Date) {
  if (userId.startsWith(WALK_IN)) return; // no account to notify
  s.notifications.unshift({
    id: nextId(s, "n"),
    userId,
    title,
    body,
    href,
    createdAt: iso(now),
    read: false,
  });
}

function log(b: Booking, kind: TimelineKind, actor: Role | "system", now: Date, note?: string) {
  b.timeline.push({ at: iso(now), kind, actor, note });
}

function must<T>(v: T | undefined | null, msg: string): T {
  if (v === undefined || v === null) throw new RuleError(msg);
  return v;
}

function bookingOf(s: DbState, id: string): Booking {
  return must(s.bookings.find((b) => b.id === id), "Booking not found.");
}
function packageOf(s: DbState, id: string): Package {
  return must(s.packages.find((p) => p.id === id), "Trip not found.");
}

function refreshPayment(s: DbState, b: Booking) {
  b.paymentStatus = derivePaymentStatus(
    b,
    s.payments.filter((p) => p.bookingId === b.id),
    s.refunds,
  );
}

function assertOrganizerOf(s: DbState, pkg: Package, userId: string) {
  if (pkg.organizerId !== userId) throw new RuleError("Only this trip's organizer can do that.");
}

// ── reconcile: time-driven changes (expiry, completion, overdue) ───────────

export function reconcile(state: DbState, now: Date = nowOf(state)): DbState {
  const s = clone(state);
  let changed = false;

  for (const b of s.bookings) {
    const pkg = s.packages.find((p) => p.id === b.packageId);
    if (!pkg) continue;

    if ((b.status === "pending" || b.status === "awaiting_payment") && b.holdExpiresAt && !holdPaused(b, now)) {
      if (new Date(b.holdExpiresAt).getTime() <= now.getTime()) {
        const why =
          b.holdReason === "organizer_reply"
            ? "The organizer did not answer within 24 hours."
            : "No receipt was uploaded within 24 hours of approval.";
        b.status = "expired";
        b.holdExpiresAt = null;
        b.holdReason = null;
        log(b, "expired", "system", now, why);
        notify(s, b.travelerId, "Request expired", `${pkg.content.name}: ${why}`, `/bookings/${b.id}`, now);
        notify(s, pkg.organizerId, "Hold expired", `${pkg.content.name}: slots released.`, `/organizer/requests`, now);
        changed = true;
      }
    }

    // New dates nobody answered close on the new start day (the moment the pauses end and answering stops).
    const dc = b.dateChange;
    if (dc?.status === "open" && !canAnswerDateChange(b, now)) {
      dc.status = "lapsed";
      changed = true;
      // Only a booking still on the trip needs telling; an expired or cancelled one already was.
      if (b.status === "pending" || b.status === "awaiting_payment" || b.status === "confirmed") {
        log(b, "dates_lapsed", "system", now, `${dc.newStart} to ${dc.newEnd}`);
        notify(
          s,
          b.travelerId,
          "Date change closed",
          `${pkg.content.name}: the new dates have started without an answer, so your booking stays on them.`,
          `/bookings/${b.id}`,
          now,
        );
        notify(
          s,
          pkg.organizerId,
          "No answer to the new dates",
          `${b.travelerNames[0]} did not answer the new dates for ${pkg.content.name}. The booking stays on the new dates.`,
          "/organizer/requests",
          now,
        );
      }
    }

    if (
      b.status === "confirmed" &&
      now.getTime() > endOfDay(pkg.content.endDate).getTime() &&
      !s.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"))
    ) {
      b.status = "completed";
      log(b, "completed", "system", now);
      notify(s, b.travelerId, "Trip completed", `How was ${pkg.content.name}? You can leave a review.`, `/bookings/${b.id}/review`, now);
      changed = true;
    }

    const payments = s.payments.filter((p) => p.bookingId === b.id);
    if (isOverdue(b, payments, now) && !b.overdueNotifiedAt) {
      b.overdueNotifiedAt = iso(now);
      log(b, "overdue", "system", now, "Balance is past its due date.");
      notify(s, b.travelerId, "Balance overdue", `${pkg.content.name}: pay your balance and upload the receipt.`, `/bookings/${b.id}/pay`, now);
      notify(s, pkg.organizerId, "Balance overdue", `A joiner on ${pkg.content.name} is past the balance due date.`, `/organizer/requests`, now);
      changed = true;
    }
  }

  // Reminders go out once each. Only for trips that are still on, and not while a date change waits for an answer.
  for (const b of s.bookings) {
    const pkg = s.packages.find((p) => p.id === b.packageId);
    if (!pkg || pkg.status !== "published" || b.status !== "confirmed" || b.dateChange?.status === "open") continue;
    const sent = (b.remindersSent ??= []);
    const payments = s.payments.filter((p) => p.bookingId === b.id);
    const paid = verifiedPaid(payments, b.id);
    const dueIn = endOfDay(b.balanceDueDate).getTime() - now.getTime();
    if (
      b.plan === "down_plus_balance" && paid < bookingTotal(b) && dueIn > 0 && dueIn <= 3 * 24 * 60 * 60 * 1000 &&
      !sent.includes("balance-3d") && !payments.some((p) => p.status === "submitted")
    ) {
      sent.push("balance-3d");
      notify(s, b.travelerId, "Balance due soon", `${pkg.content.name}: pay ₱${(bookingTotal(b) - paid).toLocaleString("en-PH")} by ${b.balanceDueDate}.`, `/bookings/${b.id}/pay`, now);
      changed = true;
    }
    const d = daysUntil(pkg.content.startDate, now);
    if (d === 1 && !sent.includes("trip-1d")) {
      sent.push("trip-1d", "trip-7d");
      notify(s, b.travelerId, "Your trip leaves tomorrow", `${pkg.content.name}. Meet at ${pkg.content.meetingPoint}.`, `/bookings/${b.id}`, now);
      changed = true;
    } else if (d > 1 && d <= 7 && !sent.includes("trip-7d")) {
      sent.push("trip-7d");
      notify(s, b.travelerId, `Your trip leaves in ${d} days`, `${pkg.content.name}. Meet at ${pkg.content.meetingPoint}. Check the group page for updates.`, `/bookings/${b.id}`, now);
      changed = true;
    }
  }

  // The trip needs a minimum number of joiners: warn the organizer once, close to departure.
  for (const pkg of s.packages) {
    const min = pkg.content.minSlots;
    if (pkg.status !== "published" || !min || pkg.minAlertAt) continue;
    const d = daysUntil(pkg.content.startDate, now);
    const taken = slotsTaken(s.bookings, pkg.id);
    if (d >= 1 && d <= MIN_ALERT_DAYS && taken < min) {
      pkg.minAlertAt = iso(now);
      notify(
        s,
        pkg.organizerId,
        "Minimum joiners not reached",
        `${pkg.content.name} leaves in ${d} day${d === 1 ? "" : "s"} with ${taken} of ${min} needed. Move the date, or cancel the departure with full refunds.`,
        "/organizer/departures",
        now,
      );
      changed = true;
    }
  }

  if (changed) for (const b of s.bookings) refreshPayment(s, b);
  return changed ? s : state;
}

// ── traveler: request ──────────────────────────────────────────────────────

export interface RequestBookingInput {
  packageId: string;
  travelerId: string;
  travelerNames: string[];
  /** Birth date (YYYY-MM-DD) of each traveler, same order as the names. */
  travelerBirthdates: string[];
  /** The booking form always sends it. */
  emergencyContact?: EmergencyContact;
  plan: PaymentPlan;
  /** The price the traveler saw. If it changed since (an approved edit), the request is refused so nobody is booked at a price they did not see. */
  expectedPricePerSeat?: number;
  expectedDownPaymentPerSeat?: number;
}

export function requestBooking(state: DbState, input: RequestBookingInput, now = nowOf(state)): { state: DbState; bookingId: string } {
  const s = clone(state);
  const pkg = packageOf(s, input.packageId);
  const c = pkg.content;
  const seats = input.travelerNames.length;
  const requester = s.users.find((u) => u.id === input.travelerId);
  if (!requester || requester.role !== "traveler") throw new RuleError("Only travelers can request a seat.");

  if (pkg.status !== "published") throw new RuleError("This trip is not open for requests.");
  if (
    (input.expectedPricePerSeat !== undefined && input.expectedPricePerSeat !== c.pricePerSeat) ||
    (input.expectedDownPaymentPerSeat !== undefined && input.expectedDownPaymentPerSeat !== c.downPaymentPerSeat)
  )
    throw new RuleError("The price changed while you were booking. Review the new price, then request again.");
  if (now.getTime() >= startOfDay(c.startDate).getTime()) throw new RuleError("This trip has already started.");
  if (seats < 1 || seats > MAX_SEATS) throw new RuleError(`Request 1 to ${MAX_SEATS} seats.`);
  if (input.travelerNames.some((n) => n.trim().length < 2)) throw new RuleError("Enter every traveler's full name.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
  if (
    input.travelerBirthdates.length !== seats ||
    input.travelerBirthdates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d > today || d < "1900-01-01")
  )
    throw new RuleError("Enter every traveler's birth date.");
  const contact = input.emergencyContact && { name: input.emergencyContact.name.trim(), phone: input.emergencyContact.phone.trim() };
  if (contact && (contact.name.length < 2 || contact.phone.replace(/\D/g, "").length < 7))
    throw new RuleError("Enter the emergency contact's name and phone number.");
  if (slotsLeft(pkg, s.bookings) === 0) throw new RuleError("This trip is full.");
  if (seats > slotsLeft(pkg, s.bookings))
    throw new RuleError(`Only ${slotsLeft(pkg, s.bookings)} slot${slotsLeft(pkg, s.bookings) === 1 ? "" : "s"} left.`);
  if (input.plan === "down_plus_balance") {
    if (now.getTime() > endOfDay(c.balanceDueDate).getTime())
      throw new RuleError("The balance due date has passed. Pay in full.");
    if (c.downPaymentPerSeat >= c.pricePerSeat) throw new RuleError("This trip has no down-payment option.");
  }

  const b: Booking = {
    id: nextId(s, "bk"),
    packageId: pkg.id,
    travelerId: input.travelerId,
    seats,
    travelerNames: input.travelerNames.map((n) => n.trim()),
    travelerBirthdates: [...input.travelerBirthdates],
    ...(contact ? { emergencyContact: contact } : {}),
    plan: input.plan,
    status: "pending",
    paymentStatus: "unpaid",
    pricePerSeat: c.pricePerSeat,
    downPaymentPerSeat: c.downPaymentPerSeat,
    balanceDueDate: c.balanceDueDate,
    refundTerms: refundTermsOf(c),
    holdExpiresAt: iso(new Date(now.getTime() + HOLD_MS)),
    holdReason: "organizer_reply",
    createdAt: iso(now),
    timeline: [],
  };
  log(b, "requested", "traveler", now);
  s.bookings.push(b);
  notify(s, pkg.organizerId, "New booking request", `${seats} seat${seats > 1 ? "s" : ""} on ${c.name}.`, `/organizer/requests`, now);
  return { state: s, bookingId: b.id };
}

// ── organizer: approve / decline ───────────────────────────────────────────

export function approveBooking(state: DbState, input: { bookingId: string; organizerId: string }, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now)); // a lapsed hold must expire before anyone can act on it
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (b.status === "expired") throw new RuleError("This request expired because it was not answered within 24 hours. The slots were released.");
  if (b.status !== "pending") throw new RuleError("Only a pending request can be approved.");
  b.status = "awaiting_payment";
  b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
  b.holdReason = "receipt_upload";
  log(b, "approved", "organizer", now);
  notify(s, b.travelerId, "Request approved", `Pay and upload your receipt within 24 hours for ${pkg.content.name}.`, `/bookings/${b.id}/pay`, now);
  refreshPayment(s, b);
  return s;
}

export function declineBooking(state: DbState, input: { bookingId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (b.status === "expired") throw new RuleError("This request already expired and the slots were released.");
  if (b.status !== "pending") throw new RuleError("Only a pending request can be declined.");
  if (!input.reason.trim()) throw new RuleError("Give the joiner a reason.");
  b.status = "declined";
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason.trim();
  log(b, "declined", "organizer", now, b.reason);
  notify(s, b.travelerId, "Request declined", `${pkg.content.name}: ${b.reason}`, `/bookings/${b.id}`, now);
  return s;
}

// ── payments ───────────────────────────────────────────────────────────────

export interface SubmitReceiptInput {
  bookingId: string;
  travelerId: string;
  method: PaymentMethod;
  receiptName: string;
  receiptData: string | null;
}

export function submitReceipt(state: DbState, input: SubmitReceiptInput, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (b.status === "expired") throw new RuleError("This booking expired: no receipt was uploaded within 24 hours of approval, so the slots were released. Request the trip again.");
  if (s.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved")))
    throw new RuleError("A refund is open on this booking, so no more payments can be sent.");
  if (b.dateChange?.status === "open")
    throw new RuleError("The trip dates changed. Accept the new dates, or cancel, before you pay.");
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  const next = nextRequiredPayment(b, payments);
  if (!next) throw new RuleError("Nothing left to pay on this booking.");
  if (payments.some((p) => p.status === "submitted")) throw new RuleError("A receipt is already waiting for review.");
  if (!input.receiptName) throw new RuleError("Attach your receipt.");

  const p: Payment = {
    id: nextId(s, "pay"),
    bookingId: b.id,
    kind: next.kind,
    amount: next.amount,
    method: input.method,
    receiptName: input.receiptName,
    receiptData: input.receiptData,
    status: "submitted",
    submittedAt: iso(now),
  };
  s.payments.push(p);
  // A submitted receipt stops the 24-hour clock.
  if (b.status === "awaiting_payment") {
    b.holdExpiresAt = null;
    b.holdReason = null;
  }
  log(b, "receipt_submitted", "traveler", now);
  notify(s, pkg.organizerId, "Receipt to check", `${pkg.content.name}: a joiner uploaded a receipt.`, `/organizer/receipts`, now);
  refreshPayment(s, b);
  return s;
}

export function verifyReceipt(state: DbState, input: { paymentId: string; organizerId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (p.status !== "submitted") throw new RuleError("This receipt was already reviewed.");
  if (b.status !== "awaiting_payment" && b.status !== "confirmed")
    throw new RuleError("This booking is no longer active, so the receipt cannot be verified.");
  p.status = "verified";
  p.decidedAt = iso(now);
  const wasAwaiting = b.status === "awaiting_payment";
  if (wasAwaiting) {
    // First required amount verified → confirmed.
    b.status = "confirmed";
    b.holdExpiresAt = null;
    b.holdReason = null;
  }
  log(b, "receipt_verified", "organizer", now);
  refreshPayment(s, b);
  notify(
    s,
    b.travelerId,
    wasAwaiting ? "Booking confirmed" : "Payment verified",
    `${pkg.content.name}: your payment was verified.`,
    `/bookings/${b.id}`,
    now,
  );
  return s;
}

export function rejectReceipt(state: DbState, input: { paymentId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (p.status !== "submitted") throw new RuleError("This receipt was already reviewed.");
  if (!input.reason.trim()) throw new RuleError("Tell the joiner what is wrong with the receipt.");
  p.status = "rejected";
  p.rejectReason = input.reason.trim();
  p.decidedAt = iso(now);
  // A rejected receipt restarts the 24-hour clock.
  if (b.status === "awaiting_payment") {
    b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
    b.holdReason = "receipt_upload";
  }
  log(b, "receipt_rejected", "organizer", now, p.rejectReason);
  notify(s, b.travelerId, "Receipt rejected", `${pkg.content.name}: ${p.rejectReason}`, `/bookings/${b.id}/pay`, now);
  refreshPayment(s, b);
  return s;
}

// ── traveler: cancel ───────────────────────────────────────────────────────

export function cancelBooking(state: DbState, input: { bookingId: string; travelerId: string; reason?: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (b.status !== "pending" && b.status !== "awaiting_payment")
    throw new RuleError(
      b.status === "confirmed"
        ? "This booking has money paid. Request a refund instead."
        : "This booking can no longer be cancelled.",
    );
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  if (payments.some((p) => p.status === "submitted"))
    throw new RuleError("Your receipt is being checked. Message the organizer or wait for the result.");
  if (verifiedPaid(payments, b.id) > 0) throw new RuleError("This booking has money paid. Request a refund instead.");
  b.status = "cancelled";
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason?.trim() || undefined;
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  notify(s, pkg.organizerId, "Request cancelled", `A joiner cancelled their request for ${pkg.content.name}.`, `/organizer/requests`, now);
  refreshPayment(s, b);
  return s;
}

// ── traveler: request a refund (booking has verified money) ────────────────

export function requestRefund(state: DbState, input: { bookingId: string; travelerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (b.status !== "confirmed") throw new RuleError("A refund can only be requested on a confirmed booking.");
  if (b.dateChange?.status === "open")
    throw new RuleError("The trip dates changed. Answer the date change on your booking page first.");
  const paid = verifiedPaid(s.payments, b.id);
  if (paid <= 0) throw new RuleError("Nothing has been paid on this booking.");
  if (s.payments.some((p) => p.bookingId === b.id && p.status === "submitted"))
    throw new RuleError("Your latest receipt is still being checked. Wait for the result, then request the refund.");
  if (s.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved")))
    throw new RuleError("A refund request is already open.");
  if (!input.reason.trim()) throw new RuleError("Tell the organizer why you are cancelling.");
  const eligible = bookingRefundEligibility(b, pkg.content, now);
  if (eligible.kind === "non_refundable") throw new RuleError("This package is non-refundable, so a refund can't be requested.");
  if (eligible.kind === "closed") throw new RuleError("The refund window for this package has closed.");
  s.refunds.push({
    id: nextId(s, "rf"),
    bookingId: b.id,
    amount: paid,
    reason: input.reason.trim(),
    origin: "traveler",
    status: "requested",
    requestedAt: iso(now),
  });
  log(b, "refund_requested", "traveler", now, input.reason.trim());
  notify(s, pkg.organizerId, "Refund requested", `A joiner asked for a refund on ${pkg.content.name}.`, `/organizer/refunds`, now);
  refreshPayment(s, b);
  return s;
}

// ── traveler: give up a paid seat that has no refund ───────────────────────

/**
 * The traveler can't go and no refund is possible (non-refundable, or the window closed):
 * they give the seat back so someone else can take it. The money paid stays with the organizer
 * under the terms the booking was made under, so no refund is opened.
 * `seatReleaseRefusal` says why it can't happen now (null = allowed); the screen and the action share it.
 */
export function seatReleaseRefusal(state: DbState, input: { bookingId: string; travelerId: string }, now = nowOf(state)): string | null {
  const b = state.bookings.find((x) => x.id === input.bookingId);
  if (!b) return "Booking not found.";
  const pkg = state.packages.find((p) => p.id === b.packageId);
  if (!pkg) return "Trip not found.";
  if (b.travelerId !== input.travelerId) return "This is not your booking.";
  if (b.status !== "confirmed") return "Only a confirmed booking can give up its seat.";
  if (now.getTime() >= startOfDay(pkg.content.startDate).getTime()) return "This trip has already started.";
  if (verifiedPaid(state.payments, b.id) <= 0) return "Nothing has been paid on this booking. Cancel it instead.";
  if (b.dateChange?.status === "open") return "The trip dates changed. Answer the date change on your booking page first.";
  if (state.payments.some((p) => p.bookingId === b.id && p.status === "submitted"))
    return "Your latest receipt is still being checked. Wait for the result first.";
  if (state.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"))) return "A refund is open on this booking.";
  if (bookingRefundEligibility(b, pkg.content, now).kind === "eligible")
    return "You can still ask for a refund on this booking. Request a refund instead.";
  return null;
}

export function releaseSeat(state: DbState, input: { bookingId: string; travelerId: string; reason?: string }, now = nowOf(state)): DbState {
  const refusal = seatReleaseRefusal(state, input, now);
  if (refusal) throw new RuleError(refusal);
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  b.status = "cancelled";
  // Only a paid booking with no refund gets here: same rule as a date change, the seats are not sold twice.
  b.seatsKept = true;
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason?.trim() || undefined;
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  const lead = b.travelerNames[0];
  notify(
    s,
    pkg.organizerId,
    "A joiner gave up their seat",
    `${lead} gave up ${b.seats === 1 ? "their seat" : `${b.seats} seats`} on ${pkg.content.name}. No refund is due under the booking's terms, so ${b.seats === 1 ? "the seat stays" : "the seats stay"} empty and cannot be booked again.`,
    `/organizer/departures/${pkg.id}`,
    now,
  );
  refreshPayment(s, b);
  return s;
}

// ── organizer: packages ────────────────────────────────────────────────────

export function emptyContent(): PackageContent {
  return {
    name: "",
    destination: "",
    startDate: "",
    endDate: "",
    meetingPoint: "",
    itinerary: [{ title: "", details: "" }],
    inclusions: [],
    exclusions: [],
    pricePerSeat: 0,
    totalSlots: 0,
    downPaymentPerSeat: 0,
    balanceDueDate: "",
    refundPolicy: "",
    photos: [],
  };
}

export function createPackageDraft(state: DbState, input: { organizerId: string }, now = nowOf(state)): { state: DbState; packageId: string } {
  const s = clone(state);
  if (!s.organizers.some((o) => o.userId === input.organizerId)) throw new RuleError("Only organizers can create packages.");
  const pkg: Package = {
    id: nextId(s, "pk"),
    organizerId: input.organizerId,
    status: "draft",
    content: emptyContent(),
    pendingEdit: null,
    createdAt: iso(now),
  };
  s.packages.push(pkg);
  return { state: s, packageId: pkg.id };
}

function ownPackage(s: DbState, packageId: string, organizerId: string): Package {
  const pkg = packageOf(s, packageId);
  assertOrganizerOf(s, pkg, organizerId);
  return pkg;
}

const STARTED_DATES = "This trip has already started, so its dates can no longer change.";
/** A live departure's dates are fixed from its start day: moving them would reopen every joiner's answer. */
function datesLocked(pkg: Package, next: PackageContent, now: Date): boolean {
  return datesChanged(pkg.content, next) && !!pkg.content.startDate && now.getTime() >= startOfDay(pkg.content.startDate).getTime();
}

export function savePackage(state: DbState, input: { packageId: string; organizerId: string; content: PackageContent }, now = nowOf(state)): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  const c = input.content;
  if (pkg.status === "cancelled") throw new RuleError("A cancelled departure cannot be edited.");
  if (!validRefundDays(c.refundDaysBefore))
    throw new RuleError("The refund window must be a whole number of days, 0 or more, or left empty.");
  if (pkg.status === "pending_review") {
    const incomplete = missingForPublish(c);
    if (incomplete.length) throw new RuleError(`This package is waiting for approval, so it must stay complete. Missing or invalid: ${incomplete.join(", ")}.`);
  }
  if (pkg.status === "draft" || pkg.status === "rejected" || pkg.status === "pending_review") {
    pkg.content = c;
    if (pkg.status === "rejected") pkg.status = "draft";
    return s;
  }
  // published
  if (pkg.pendingEdit) throw new RuleError("An edit is already waiting for admin review. Wait for the decision first.");
  if (datesLocked(pkg, c, now)) throw new RuleError(STARTED_DATES);
  if (c.totalSlots < slotsTaken(s.bookings, pkg.id))
    throw new RuleError(`${slotsTaken(s.bookings, pkg.id)} slots are already booked. Total slots cannot go below that.`);
  const missing = missingForPublish(c);
  if (missing.length) throw new RuleError(`Missing or invalid: ${missing.join(", ")}.`);
  if (needsApproval(pkg.content, c)) pkg.pendingEdit = c; // public version stays until admin approves
  else pkg.content = c; // other edits go live at once
  return s;
}

export function submitPackageForReview(state: DbState, input: { packageId: string; organizerId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  const org = must(s.organizers.find((o) => o.userId === input.organizerId), "Organizer not found.");
  if (pkg.status !== "draft" && pkg.status !== "rejected") throw new RuleError("Only a draft can be submitted for review.");
  if (org.verification !== "verified")
    throw new RuleError("Upload your documents and wait for verification before publishing. You can keep drafting.");
  const missing = missingForPublish(pkg.content, now);
  if (missing.length) throw new RuleError(`Before you submit, complete: ${missing.join(", ")}.`);
  pkg.status = "pending_review";
  pkg.reviewNote = undefined;
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Listing to review", `${pkg.content.name} is waiting for approval.`, "/admin/listings", now);
  return s;
}

export function duplicatePackage(state: DbState, input: { packageId: string; organizerId: string }, now = nowOf(state)): { state: DbState; packageId: string } {
  const s = clone(state);
  const src = ownPackage(s, input.packageId, input.organizerId);
  const copy: Package = {
    id: nextId(s, "pk"),
    organizerId: src.organizerId,
    status: "draft",
    // New departure: same content, dates must be set again. Goes through admin approval like any new package.
    content: { ...structuredClone(src.content), name: `${src.content.name} (new departure)`, startDate: "", endDate: "", balanceDueDate: "" },
    pendingEdit: null,
    createdAt: iso(now),
  };
  s.packages.push(copy);
  return { state: s, packageId: copy.id };
}

/** Verified payments on the booking not yet sent back (recorded refunds left out). Never below 0. */
function unrefunded(s: DbState, bookingId: string): number {
  const paid = verifiedPaid(s.payments, bookingId);
  const recorded = s.refunds
    .filter((r) => r.bookingId === bookingId && r.status === "recorded")
    .reduce((n, r) => n + r.amount, 0);
  return Math.max(0, paid - recorded);
}

/**
 * The booking ended for a reason the traveler did not choose: everything verified as paid goes back.
 * Reuses the open refund (answering a request, topping up a partial approval) so there is never a second one,
 * and leaves out what was already recorded so the total never exceeds what was paid. Returns what is owed.
 */
function approveFullRefund(s: DbState, b: Booking, input: { reason: string; decisionNote: string }, now: Date): number {
  const owed = unrefunded(s, b.id);
  const open = s.refunds.find((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"));
  if (open) {
    if (owed <= 0) {
      // Nothing left to send back: an open refund would only pay out twice.
      open.status = "rejected";
      open.decisionNote = "Everything paid was already refunded.";
      open.decidedAt = iso(now);
      log(b, "refund_rejected", "organizer", now, open.decisionNote);
      return 0;
    }
    if (open.status === "requested" || open.amount !== owed) {
      const wasRequested = open.status === "requested";
      open.amount = owed;
      open.status = "approved";
      open.decisionNote = input.decisionNote;
      open.decidedAt = iso(now);
      log(b, "refund_approved", "organizer", now, wasRequested ? "Full refund of verified payments." : "Raised to a full refund of verified payments.");
    }
  } else if (owed > 0) {
    s.refunds.push({
      id: nextId(s, "rf"),
      bookingId: b.id,
      amount: owed,
      reason: input.reason,
      origin: "organizer",
      status: "approved",
      decisionNote: input.decisionNote,
      requestedAt: iso(now),
      decidedAt: iso(now),
    });
    log(b, "refund_approved", "organizer", now, "Full refund of verified payments.");
  }
  return owed;
}

export function cancelDeparture(state: DbState, input: { packageId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if (pkg.status !== "published") throw new RuleError("Only a published departure can be cancelled.");
  if (now.getTime() > endOfDay(pkg.content.endDate).getTime()) throw new RuleError("This trip has already ended.");
  if (!input.reason.trim()) throw new RuleError("Give joiners a reason for the cancellation.");
  const reason = input.reason.trim();
  pkg.status = "cancelled";
  pkg.cancelReason = reason;

  for (const b of s.bookings.filter((x) => x.packageId === pkg.id)) {
    if (b.status !== "pending" && b.status !== "awaiting_payment" && b.status !== "confirmed") continue;
    for (const p of s.payments.filter((x) => x.bookingId === b.id && x.status === "submitted")) {
      p.status = "rejected";
      p.rejectReason = "The departure was cancelled.";
      p.decidedAt = iso(now);
    }
    b.status = "cancelled";
    b.holdExpiresAt = null;
    b.holdReason = null;
    b.reason = reason;
    b.cancelKind = "departure";
    log(b, "cancelled", "organizer", now, reason);
    const owed = approveFullRefund(s, b, { reason: "Departure cancelled by the organizer", decisionNote: reason }, now);
    notify(
      s,
      b.travelerId,
      "Departure cancelled",
      `${pkg.content.name} was cancelled: ${reason}${owed > 0 ? " Your payments will be refunded." : ""}`,
      `/bookings/${b.id}`,
      now,
    );
    refreshPayment(s, b);
  }
  return s;
}

// ── traveler: answer a date change ─────────────────────────────────────────

/** After the organizer moved the dates: accept them, or cancel. Money comes back only if `dateChangeRefundable`. */
export function respondToDateChange(
  state: DbState,
  input: { bookingId: string; travelerId: string; accept: boolean },
  now = nowOf(state),
): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  const dc = b.dateChange;
  // A lapsed change (reconcile closed it on the start day) gets the "started" message below, not this one.
  if (!dc || (dc.status !== "open" && dc.status !== "lapsed")) throw new RuleError("There is no date change waiting for your answer.");
  if (b.status !== "pending" && b.status !== "awaiting_payment" && b.status !== "confirmed") throw new RuleError("This booking is no longer active.");
  if (!canAnswerDateChange(b, now)) throw new RuleError("The new trip dates have already started, so this date change can no longer be answered.");
  dc.respondedAt = iso(now);
  const lead = b.travelerNames[0];

  if (input.accept) {
    dc.status = "accepted";
    // The new due date, never one already behind the traveler.
    const today = manilaDate(now);
    b.balanceDueDate = pkg.content.balanceDueDate < today ? today : pkg.content.balanceDueDate;
    // Overdue notice and balance reminder were about the old due date: let them go out again for the new one.
    b.overdueNotifiedAt = undefined;
    if (b.remindersSent) b.remindersSent = b.remindersSent.filter((r) => r !== "balance-3d");
    // A paused hold gets a fresh 24 hours from the answer.
    if (b.holdExpiresAt) b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
    log(b, "dates_accepted", "traveler", now, `${dc.newStart} to ${dc.newEnd}`);
    notify(s, pkg.organizerId, "New dates accepted", `${lead} accepted the new dates for ${pkg.content.name}.`, "/organizer/requests", now);
    refreshPayment(s, b);
    return s;
  }

  dc.status = "declined";
  const reason = "Declined the new trip dates";
  for (const p of s.payments.filter((x) => x.bookingId === b.id && x.status === "submitted")) {
    p.status = "rejected";
    p.rejectReason = "The booking was cancelled after the dates changed.";
    p.decidedAt = iso(now);
  }
  const paid = verifiedPaid(s.payments, b.id);
  const refunding = paid > 0 && dateChangeRefundable(b, pkg.content, s.refunds, now);
  b.status = "cancelled";
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = reason;
  b.cancelKind = "dates";
  // Paid and not refunded: the seats are still paid for, so they are not put back on sale.
  if (paid > 0 && !refunding) b.seatsKept = true;
  log(b, "dates_declined", "traveler", now, reason);
  // Within the booking's terms (or with a refund already open) everything paid comes back; otherwise nothing does.
  const owed = refunding ? approveFullRefund(s, b, { reason: "Traveler cancelled after the trip dates changed", decisionNote: reason }, now) : 0;
  notify(
    s,
    pkg.organizerId,
    "Joiner cancelled after the date change",
    `${lead} cancelled ${pkg.content.name}.${b.seatsKept ? ` No refund is due under the booking's terms, so ${b.seats === 1 ? "the seat stays" : "the seats stay"} empty and cannot be booked again. The trip goes ahead.` : ` The slots are open again.${owed > 0 ? " A full refund is approved. Send it, then record it." : ""}`}`,
    owed > 0 ? "/organizer/refunds" : `/organizer/departures/${pkg.id}`,
    now,
  );
  refreshPayment(s, b);
  return s;
}

// ── organizer: refunds ─────────────────────────────────────────────────────

function refundOf(s: DbState, id: string) {
  const r = must(s.refunds.find((x) => x.id === id), "Refund not found.");
  const b = bookingOf(s, r.bookingId);
  const pkg = packageOf(s, b.packageId);
  return { r, b, pkg };
}

export function approveRefund(state: DbState, input: { refundId: string; organizerId: string; amount?: number; note?: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { r, b, pkg } = refundOf(s, input.refundId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (r.status !== "requested") throw new RuleError("This refund request was already answered.");
  const paid = verifiedPaid(s.payments, b.id);
  // Money already on its way back on this booking counts against what can still be refunded.
  const committed = s.refunds
    .filter((x) => x.bookingId === b.id && x.id !== r.id && (x.status === "approved" || x.status === "recorded"))
    .reduce((n, x) => n + x.amount, 0);
  const left = paid - committed;
  const amount = input.amount ?? r.amount;
  if (!Number.isInteger(amount)) throw new RuleError("Refund amount must be a whole number of pesos.");
  if (!(amount > 0) || amount > left)
    throw new RuleError(
      committed > 0
        ? `Refund amount must be between 1 and what is left to refund (${left} of ${paid} paid).`
        : `Refund amount must be between 1 and what was paid (${paid}).`,
    );
  r.amount = amount;
  r.status = "approved";
  r.decisionNote = input.note?.trim() || undefined;
  r.decidedAt = iso(now);
  log(b, "refund_approved", "organizer", now, r.decisionNote);
  notify(s, b.travelerId, "Refund approved", `${pkg.content.name}: the organizer will send your refund.`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

export function rejectRefund(state: DbState, input: { refundId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { r, b, pkg } = refundOf(s, input.refundId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (r.status !== "requested") throw new RuleError("This refund request was already answered.");
  if (!input.reason.trim()) throw new RuleError("Tell the joiner why the refund is rejected.");
  r.status = "rejected";
  r.decisionNote = input.reason.trim();
  r.decidedAt = iso(now);
  log(b, "refund_rejected", "organizer", now, r.decisionNote);
  notify(s, b.travelerId, "Refund rejected", `${pkg.content.name}: ${r.decisionNote}`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** The organizer sent the money back outside the app and records it here. */
export function recordRefund(state: DbState, input: { refundId: string; organizerId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { r, b, pkg } = refundOf(s, input.refundId);
  assertOrganizerOf(s, pkg, input.organizerId);
  if (r.status !== "approved") throw new RuleError("Approve the refund before recording it.");
  r.status = "recorded";
  r.recordedAt = iso(now);
  log(b, "refund_recorded", "organizer", now);
  if (b.status !== "cancelled") {
    b.status = "cancelled";
    b.holdExpiresAt = null;
    b.holdReason = null;
    b.reason = b.reason ?? "Cancelled after a refund.";
    b.cancelKind = "refund";
    log(b, "cancelled", "organizer", now, b.reason);
  }
  notify(s, b.travelerId, "Refund recorded", `${pkg.content.name}: the organizer recorded your refund.`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

// ── organizer: overdue balance ─────────────────────────────────────────────

/** Never automatic. Allowed only after the 3-day grace. Money already paid goes through the refund steps. */
export function cancelOverdueBooking(state: DbState, input: { bookingId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  assertOrganizerOf(s, pkg, input.organizerId);
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  if (!canOrganizerCancelOverdue(b, payments, now))
    throw new RuleError("A booking can be cancelled for an overdue balance only after the 3-day grace period.");
  if (!input.reason.trim()) throw new RuleError("Give the joiner a reason.");
  // What was paid minus what was already sent back: never ask to refund more than is left.
  const owed = unrefunded(s, b.id);
  b.status = "cancelled";
  b.reason = input.reason.trim();
  b.cancelKind = "overdue";
  log(b, "cancelled", "organizer", now, b.reason);
  // A refund the traveler already asked for (or one already approved) covers this money: never open a second one.
  // Left as is: the organizer still decides it, and approveRefund caps it at what is left.
  const openRefund = s.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"));
  if (owed > 0 && !openRefund) {
    // Starts as a request on purpose: after an overdue balance the organizer still decides the refund.
    s.refunds.push({
      id: nextId(s, "rf"),
      bookingId: b.id,
      amount: owed,
      reason: "Cancelled for an overdue balance",
      origin: "organizer",
      status: "requested",
      requestedAt: iso(now),
    });
    log(b, "refund_requested", "organizer", now, "Money already paid goes through the refund steps.");
  }
  notify(s, b.travelerId, "Booking cancelled", `${pkg.content.name}: cancelled for an overdue balance. ${b.reason}`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

// ── organizer: announcements, settings ─────────────────────────────────────

export function postAnnouncement(state: DbState, input: { packageId: string; organizerId: string; title: string; text: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if (pkg.status !== "published") throw new RuleError("Announcements go to the joiners of a published departure.");
  if (!input.title.trim() || !input.text.trim()) throw new RuleError("Add a title and a message.");
  s.announcements.unshift({
    id: nextId(s, "an"),
    packageId: pkg.id,
    organizerId: input.organizerId,
    title: input.title.trim(),
    text: input.text.trim(),
    createdAt: iso(now),
  });
  const joiners = new Set(s.bookings.filter((b) => b.packageId === pkg.id && b.status === "confirmed").map((b) => b.travelerId));
  for (const id of joiners) notify(s, id, input.title.trim(), `${pkg.content.name}: ${input.text.trim()}`, "/bookings", now);
  return s;
}

export function updateOrganizerProfile(
  state: DbState,
  input: { organizerId: string; brand: string; bio: string; gcashNumber: string; bankDetails: string },
): DbState {
  const s = clone(state);
  const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
  if (!input.brand.trim()) throw new RuleError("Enter your business or brand name.");
  o.brand = input.brand.trim();
  o.bio = input.bio.trim();
  o.gcashNumber = input.gcashNumber.trim();
  o.bankDetails = input.bankDetails.trim();
  return s;
}

export function submitVerificationDocs(state: DbState, input: { organizerId: string; idDocName: string; permitDocName: string; dotDocName?: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
  if (!input.idDocName || !input.permitDocName) throw new RuleError("Upload both a government ID and a business permit.");
  if (o.verification === "verified") throw new RuleError("You are already verified.");
  o.idDocName = input.idDocName;
  o.permitDocName = input.permitDocName;
  o.dotDocName = input.dotDocName || null;
  o.verification = "pending";
  o.verificationNote = undefined;
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Organizer to verify", `${o.brand} uploaded documents.`, "/admin/organizers", now);
  return s;
}

// ── accounts (front-end demo: no passwords, no email is sent; real auth is Phase 7) ──

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function signUp(
  state: DbState,
  input: { name: string; email: string; phone: string; role: "traveler" | "organizer"; brand?: string },
): { state: DbState; userId: string } {
  const s = clone(state);
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (name.length < 2) throw new RuleError("Enter your full name.");
  if (!EMAIL.test(email)) throw new RuleError("Enter a valid email address.");
  if (s.users.some((u) => u.email.toLowerCase() === email)) throw new RuleError("An account with that email already exists. Sign in instead.");
  if (input.role !== "traveler" && input.role !== "organizer") throw new RuleError("Choose traveler or organizer.");
  const brand = (input.brand ?? "").trim();
  if (input.role === "organizer" && brand.length < 2) throw new RuleError("Enter your business or brand name.");
  const user: User = { id: nextId(s, "u"), name, email, phone: input.phone.trim(), role: input.role };
  s.users.push(user);
  if (input.role === "organizer") {
    s.organizers.push({
      userId: user.id,
      brand,
      bio: "",
      verification: "unverified",
      idDocName: null,
      permitDocName: null,
      gcashNumber: "",
      bankDetails: "",
    });
  }
  s.sessionUserId = user.id;
  return { state: s, userId: user.id };
}

export function signIn(state: DbState, input: { email: string }): { state: DbState; userId: string } {
  const email = input.email.trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === email);
  if (!user) throw new RuleError("No account uses that email. Check the address or sign up.");
  return { state: { ...state, sessionUserId: user.id }, userId: user.id };
}

export function signOut(state: DbState): DbState {
  return { ...state, sessionUserId: null };
}

export function updateProfile(state: DbState, input: { userId: string; name: string; phone: string }): DbState {
  const s = clone(state);
  const u = must(s.users.find((x) => x.id === input.userId), "Account not found.");
  if (input.name.trim().length < 2) throw new RuleError("Enter your full name.");
  u.name = input.name.trim();
  u.phone = input.phone.trim();
  return s;
}

// ── traveler: saved trips and trip checklist ───────────────────────────────

export function toggleSavedTrip(state: DbState, input: { userId: string; packageId: string }): DbState {
  const s = clone(state);
  const u = must(s.users.find((x) => x.id === input.userId), "Account not found.");
  if (u.role !== "traveler") throw new RuleError("Only travelers can save trips.");
  const saved = u.savedTripIds ?? [];
  if (saved.includes(input.packageId)) u.savedTripIds = saved.filter((id) => id !== input.packageId);
  else {
    packageOf(s, input.packageId);
    u.savedTripIds = [input.packageId, ...saved];
  }
  return s;
}

export const MAX_OWN_ITEMS = 20;

function ownChecklist(s: DbState, bookingId: string, travelerId: string) {
  const b = must(s.bookings.find((x) => x.id === bookingId), "Booking not found.");
  if (b.travelerId !== travelerId) throw new RuleError("This booking belongs to another account.");
  b.checklist ??= { checked: [], own: [] };
  return b.checklist;
}

export function setChecklistItem(state: DbState, input: { bookingId: string; travelerId: string; key: string; done: boolean }): DbState {
  const s = clone(state);
  const list = ownChecklist(s, input.bookingId, input.travelerId);
  const others = list.checked.filter((k) => k !== input.key);
  list.checked = input.done ? [...others, input.key] : others;
  return s;
}

export function addChecklistItem(state: DbState, input: { bookingId: string; travelerId: string; text: string }): DbState {
  const s = clone(state);
  const list = ownChecklist(s, input.bookingId, input.travelerId);
  const text = input.text.trim();
  if (!text) throw new RuleError("Write the reminder first.");
  if (list.own.length >= MAX_OWN_ITEMS) throw new RuleError(`You can add up to ${MAX_OWN_ITEMS} reminders.`);
  list.own.push({ id: nextId(s, "ck"), text: text.slice(0, 120) });
  return s;
}

export function removeChecklistItem(state: DbState, input: { bookingId: string; travelerId: string; id: string }): DbState {
  const s = clone(state);
  const list = ownChecklist(s, input.bookingId, input.travelerId);
  list.own = list.own.filter((o) => o.id !== input.id);
  list.checked = list.checked.filter((k) => k !== `own:${input.id}`);
  return s;
}

// ── organizer: walk-in bookings ────────────────────────────────────────────

export interface WalkInInput {
  packageId: string;
  organizerId: string;
  travelerNames: string[];
  /** Optional, same order as the names ("" when unknown). */
  travelerBirthdates: string[];
  phone: string;
  emergencyContact?: EmergencyContact;
  /** Whole pesos already received, 0 or more. */
  amountPaid: number;
}

const wholePesos = (n: number) => Number.isInteger(n) && n >= 0;

function cashPayment(s: DbState, b: Booking, amount: number, now: Date) {
  const paid = verifiedPaid(s.payments, b.id);
  s.payments.push({
    id: nextId(s, "pay"),
    bookingId: b.id,
    kind: paid + amount >= bookingTotal(b) ? (paid > 0 ? "balance" : "full") : paid > 0 ? "balance" : "down",
    amount,
    method: "cash",
    receiptName: "Recorded by the organizer",
    receiptData: null,
    status: "verified",
    submittedAt: iso(now),
    decidedAt: iso(now),
  });
  log(b, "receipt_verified", "organizer", now, "Received outside the app.");
}

/** Someone who booked in person or by chat: they take slots and show on the passenger list like anyone else. */
export function addWalkInBooking(state: DbState, input: WalkInInput, now = nowOf(state)): { state: DbState; bookingId: string } {
  const s = clone(reconcile(state, now));
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  const c = pkg.content;
  if (pkg.status !== "published") throw new RuleError("Only a published departure takes bookings.");
  if (now.getTime() > endOfDay(c.endDate).getTime()) throw new RuleError("This trip has already ended.");
  const names = input.travelerNames.map((n) => n.trim());
  if (names.length < 1 || names.length > MAX_SEATS) throw new RuleError(`Add 1 to ${MAX_SEATS} joiners at a time.`);
  if (names.some((n) => n.length < 2)) throw new RuleError("Enter every joiner's full name.");
  if (input.phone.replace(/\D/g, "").length < 7) throw new RuleError("Enter a phone number you can reach them on.");
  const left = slotsLeft(pkg, s.bookings);
  if (names.length > left) throw new RuleError(left === 0 ? "This trip is full." : `Only ${left} slot${left === 1 ? "" : "s"} left.`);
  const total = c.pricePerSeat * names.length;
  if (!wholePesos(input.amountPaid) || input.amountPaid > total) throw new RuleError(`Enter what you received, from 0 to ${total} pesos.`);
  const contact = input.emergencyContact && { name: input.emergencyContact.name.trim(), phone: input.emergencyContact.phone.trim() };

  const id = nextId(s, "bk");
  const b: Booking = {
    id,
    packageId: pkg.id,
    travelerId: `${WALK_IN}${id}`,
    walkIn: { phone: input.phone.trim() },
    seats: names.length,
    travelerNames: names,
    travelerBirthdates: names.map((_, i) => input.travelerBirthdates[i] ?? ""),
    ...(contact?.name || contact?.phone ? { emergencyContact: contact } : {}),
    plan: input.amountPaid >= total ? "full" : "down_plus_balance",
    status: "confirmed",
    paymentStatus: "unpaid",
    pricePerSeat: c.pricePerSeat,
    downPaymentPerSeat: c.downPaymentPerSeat,
    balanceDueDate: c.balanceDueDate,
    refundTerms: refundTermsOf(c),
    holdExpiresAt: null,
    holdReason: null,
    createdAt: iso(now),
    timeline: [],
  };
  log(b, "approved", "organizer", now, "Added by the organizer.");
  s.bookings.push(b);
  if (input.amountPaid > 0) cashPayment(s, b, input.amountPaid, now);
  refreshPayment(s, b);
  return { state: s, bookingId: b.id };
}

function ownWalkIn(s: DbState, bookingId: string, organizerId: string) {
  const b = bookingOf(s, bookingId);
  const pkg = ownPackage(s, b.packageId, organizerId);
  if (!b.walkIn) throw new RuleError("Only bookings you added yourself can be changed this way.");
  if (b.status !== "confirmed" && b.status !== "completed") throw new RuleError("This booking is no longer active.");
  return { b, pkg };
}

export function recordWalkInPayment(state: DbState, input: { bookingId: string; organizerId: string; amount: number }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { b } = ownWalkIn(s, input.bookingId, input.organizerId);
  const owed = bookingTotal(b) - verifiedPaid(s.payments, b.id);
  if (!wholePesos(input.amount) || input.amount < 1 || input.amount > owed) throw new RuleError(`Enter an amount from 1 to ${owed} pesos.`);
  cashPayment(s, b, input.amount, now);
  refreshPayment(s, b);
  return s;
}

/** The walk-in is not going. Money returned becomes a refund to record; money kept keeps the seats off sale. */
export function cancelWalkInBooking(state: DbState, input: { bookingId: string; organizerId: string; reason: string; refund: boolean }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { b } = ownWalkIn(s, input.bookingId, input.organizerId);
  if (b.status !== "confirmed") throw new RuleError("This trip has already ended.");
  if (!input.reason.trim()) throw new RuleError("Say why the booking is cancelled.");
  const paid = verifiedPaid(s.payments, b.id);
  b.status = "cancelled";
  b.reason = input.reason.trim();
  b.cancelKind = "traveler";
  log(b, "cancelled", "organizer", now, b.reason);
  if (paid > 0 && input.refund) {
    s.refunds.push({ id: nextId(s, "rf"), bookingId: b.id, amount: paid, reason: b.reason, origin: "organizer", status: "approved", requestedAt: iso(now), decidedAt: iso(now) });
  } else if (paid > 0) {
    b.seatsKept = true;
  }
  refreshPayment(s, b);
  return s;
}

// ── joiner replacement ─────────────────────────────────────────────────────

/** Why a joiner on this booking can't be replaced right now (null = allowed). */
export function swapRefusal(state: DbState, bookingId: string, now = nowOf(state)): string | null {
  const b = state.bookings.find((x) => x.id === bookingId);
  const pkg = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (b.status !== "confirmed") return "Only a confirmed booking can change joiners.";
  if (now.getTime() >= startOfDay(pkg.content.startDate).getTime()) return "The trip has already started.";
  if (b.dateChange?.status === "open") return "Answer the date change first.";
  if (state.refunds.some((r) => r.bookingId === b.id && (r.status === "requested" || r.status === "approved"))) return "A refund is open on this booking.";
  return null;
}

export function requestSwap(
  state: DbState,
  input: { bookingId: string; travelerId: string; index: number; name: string; birthdate: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  const refusal = swapRefusal(s, b.id, now);
  if (refusal) throw new RuleError(refusal);
  if (b.swap) throw new RuleError("A change is already waiting for the organizer.");
  const name = input.name.trim();
  if (!Number.isInteger(input.index) || input.index < 0 || input.index >= b.seats) throw new RuleError("Pick who is being replaced.");
  if (name.length < 2) throw new RuleError("Enter the new joiner's full name.");
  if (name.toLowerCase() === b.travelerNames[input.index].toLowerCase()) throw new RuleError("That is the same person.");
  const today = manilaDate(now);
  const d = input.birthdate;
  if (!isCalendarDate(d) || d > today || d < "1900-01-01") throw new RuleError("Enter the new joiner's birth date.");
  b.swap = { index: input.index, name, birthdate: d, requestedAt: iso(now) };
  const pkg = packageOf(s, b.packageId);
  const note = `${b.travelerNames[input.index]} to ${name}`;
  log(b, "swap_requested", "traveler", now, note);
  notify(s, pkg.organizerId, "Joiner change to review", `${pkg.content.name}: ${note}.`, `/organizer/departures/${pkg.id}`, now);
  return s;
}

export function decideSwap(state: DbState, input: { bookingId: string; organizerId: string; approve: boolean }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = ownPackage(s, b.packageId, input.organizerId);
  const swap = b.swap;
  if (!swap) throw new RuleError("There is no joiner change waiting.");
  const note = `${b.travelerNames[swap.index]} to ${swap.name}`;
  if (input.approve) {
    const refusal = swapRefusal(s, b.id, now);
    if (refusal) throw new RuleError(refusal);
    b.travelerNames[swap.index] = swap.name;
    const births = b.travelerNames.map((_, i) => b.travelerBirthdates?.[i] ?? "");
    births[swap.index] = swap.birthdate;
    b.travelerBirthdates = births;
    b.checkedIn = b.checkedIn?.filter((i) => i !== swap.index);
  }
  delete b.swap;
  log(b, input.approve ? "swap_approved" : "swap_declined", "organizer", now, note);
  notify(s, b.travelerId, input.approve ? "Joiner change approved" : "Joiner change declined", `${pkg.content.name}: ${note}.`, `/bookings/${b.id}`, now);
  return s;
}

// ── meeting point check-in ─────────────────────────────────────────────────

export function setCheckIn(state: DbState, input: { bookingId: string; organizerId: string; index: number; present: boolean }): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  ownPackage(s, b.packageId, input.organizerId);
  if (b.status !== "confirmed" && b.status !== "completed") throw new RuleError("Only confirmed joiners can be checked in.");
  if (!Number.isInteger(input.index) || input.index < 0 || input.index >= b.seats) throw new RuleError("Joiner not found.");
  const others = (b.checkedIn ?? []).filter((i) => i !== input.index);
  b.checkedIn = input.present ? [...others, input.index] : others;
  return s;
}

// ── admin ──────────────────────────────────────────────────────────────────

function assertAdmin(s: DbState, adminId: string) {
  if (s.users.find((u) => u.id === adminId)?.role !== "admin") throw new RuleError("Only an administrator can do that.");
}

export function reviewOrganizer(
  state: DbState,
  input: { adminId: string; organizerId: string; approve: boolean; note?: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
  if (o.verification !== "pending") throw new RuleError("This organizer is not waiting for verification.");
  if (input.approve) {
    o.verification = "verified";
    o.verificationNote = input.note?.trim() || undefined;
    notify(s, o.userId, "You are verified", "You can now submit packages for approval.", "/organizer/packages", now);
  } else {
    if (!input.note?.trim()) throw new RuleError("Tell the organizer what to fix.");
    o.verification = "rejected";
    o.verificationNote = input.note.trim();
    notify(s, o.userId, "Verification needs changes", o.verificationNote, "/organizer/settings", now);
  }
  return s;
}

/** People who already booked did not agree to new dates: they accept, or cancel (see `dateChangeRefundable`). */
function offerDateChange(s: DbState, pkg: Package, before: PackageContent, now: Date, reason?: string) {
  pkg.minAlertAt = undefined;
  for (const b of s.bookings.filter((x) => x.packageId === pkg.id && (x.status === "pending" || x.status === "awaiting_payment" || x.status === "confirmed"))) {
    // A walk-in can't answer in the app: the booking follows the new dates, and the organizer tells them.
    if (b.walkIn) {
      b.balanceDueDate = pkg.content.balanceDueDate;
      b.overdueNotifiedAt = undefined;
      log(b, "dates_changed", "organizer", now, `${before.startDate} to ${pkg.content.startDate}`);
      notify(s, pkg.organizerId, "Tell your walk-in joiner", `${b.travelerNames[0]} (${b.walkIn.phone}) doesn't use the app. Tell them ${pkg.content.name} moved to ${pkg.content.startDate}.`, `/organizer/departures/${pkg.id}`, now);
      continue;
    }
    // A move on top of an unanswered one: the traveler still agreed only to the first dates.
    const prev = b.dateChange?.status === "open" ? b.dateChange : null;
    b.dateChange = {
      oldStart: prev ? prev.oldStart : before.startDate,
      oldEnd: prev ? prev.oldEnd : before.endDate,
      newStart: pkg.content.startDate,
      newEnd: pkg.content.endDate,
      offeredAt: iso(now),
      status: "open",
      ...(reason ? { reason } : {}),
    };
    const choice =
      verifiedPaid(s.payments, b.id) <= 0
        ? "Accept the new dates, or cancel your booking."
        : dateChangeRefundable(b, pkg.content, s.refunds, now)
          ? "Accept the new dates, or cancel for a full refund."
          : "Accept the new dates, or cancel your booking. Your booking's terms give no refund.";
    log(b, "dates_changed", "organizer", now, reason ? `${before.startDate} to ${pkg.content.startDate}. ${reason}` : `${before.startDate} to ${pkg.content.startDate}`);
    notify(
      s,
      b.travelerId,
      "The trip dates changed",
      `${pkg.content.name} moved to ${pkg.content.startDate}${reason ? ` (${reason})` : ""}. ${choice}`,
      `/bookings/${b.id}`,
      now,
    );
  }
}

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** YYYY-MM-DD naming a day the calendar has (2027-02-30 does not round-trip). */
function isCalendarDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * The organizer moves a live departure (a typhoon, a closed road). It takes effect at once, no admin wait:
 * every booked traveler gets to accept the new dates or cancel (refunded when their terms still allow it).
 * The balance due date moves with the trip. The admins are told.
 */
export function rescheduleDeparture(
  state: DbState,
  input: { packageId: string; organizerId: string; startDate: string; endDate: string; reason: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if (pkg.status !== "published") throw new RuleError("Only a published departure can be rescheduled.");
  if (!canReschedule(pkg, now)) throw new RuleError("This trip has already started, so it can no longer be rescheduled.");
  if (pkg.pendingEdit) throw new RuleError("An edit is waiting for admin review. Wait for the decision first.");
  const reason = input.reason.trim();
  if (!reason) throw new RuleError("Give joiners a reason for moving the trip.");
  if (!input.startDate || !input.endDate) throw new RuleError("Pick the new start and end dates.");
  if (!isCalendarDate(input.startDate) || !isCalendarDate(input.endDate)) throw new RuleError("Pick valid dates.");
  if (input.endDate < input.startDate) throw new RuleError("The end date can't be before the start date.");
  if (startOfDay(input.startDate).getTime() <= now.getTime()) throw new RuleError("The new start date must be in the future.");
  const before = pkg.content;
  if (input.startDate === before.startDate && input.endDate === before.endDate) throw new RuleError("Those are the current dates. Pick different ones.");

  // The balance keeps its distance from departure, but never lands in the past or on/after the new start.
  const shiftDays = Math.round((new Date(`${input.startDate}T00:00:00Z`).getTime() - new Date(`${before.startDate}T00:00:00Z`).getTime()) / 86_400_000);
  const today = manilaDate(now);
  let balance = before.balanceDueDate ? addDays(before.balanceDueDate, shiftDays) : before.balanceDueDate;
  if (balance && balance < today) balance = today;
  if (balance && balance >= input.startDate) balance = addDays(input.startDate, -1);

  pkg.content = { ...before, startDate: input.startDate, endDate: input.endDate, balanceDueDate: balance };
  (pkg.reschedules ??= []).push({
    at: iso(now),
    oldStart: before.startDate,
    oldEnd: before.endDate,
    newStart: input.startDate,
    newEnd: input.endDate,
    reason,
  });
  offerDateChange(s, pkg, before, now, reason);
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Departure rescheduled", `${pkg.content.name} moved to ${input.startDate}: ${reason}`, "/admin/listings", now);
  return s;
}

/** Approves a new package (pending_review → published) or a waiting edit (pendingEdit becomes the public version). */
export function approvePackage(state: DbState, input: { adminId: string; packageId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const pkg = packageOf(s, input.packageId);
  const org = must(s.organizers.find((o) => o.userId === pkg.organizerId), "Organizer not found.");
  if (pkg.status === "pending_review") {
    if (org.verification !== "verified") throw new RuleError("Verify the organizer before approving their package.");
    const incomplete = missingForPublish(pkg.content);
    if (incomplete.length) throw new RuleError(`This package is incomplete (${incomplete.join(", ")}). Send it back with a note.`);
    pkg.status = "published";
    pkg.reviewNote = undefined;
    notify(s, pkg.organizerId, "Package approved", `${pkg.content.name} is now live.`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  if (pkg.status === "published" && pkg.pendingEdit) {
    if (pkg.pendingEdit.totalSlots < slotsTaken(s.bookings, pkg.id))
      throw new RuleError(`${slotsTaken(s.bookings, pkg.id)} slots are now booked, more than this edit allows (${pkg.pendingEdit.totalSlots}). Send it back with a note.`);
    const incomplete = missingForPublish(pkg.pendingEdit);
    if (incomplete.length) throw new RuleError(`This edit is incomplete (${incomplete.join(", ")}). Send it back with a note.`);
    if (datesLocked(pkg, pkg.pendingEdit, now)) throw new RuleError(`${STARTED_DATES} Send this edit back with a note.`);
    const before = pkg.content;
    pkg.content = pkg.pendingEdit; // existing bookings keep their snapshots
    pkg.pendingEdit = null;
    pkg.reviewNote = undefined;
    if (datesChanged(before, pkg.content)) offerDateChange(s, pkg, before, now);
    notify(s, pkg.organizerId, "Edit approved", `Your changes to ${pkg.content.name} are live. New bookings use the new details.`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  throw new RuleError("Nothing is waiting for approval on this package.");
}

export function rejectPackage(state: DbState, input: { adminId: string; packageId: string; note: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const pkg = packageOf(s, input.packageId);
  if (!input.note.trim()) throw new RuleError("Tell the organizer what to change.");
  const note = input.note.trim();
  if (pkg.status === "pending_review") {
    pkg.status = "rejected";
    pkg.reviewNote = note;
    notify(s, pkg.organizerId, "Package needs changes", `${pkg.content.name}: ${note}`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  if (pkg.status === "published" && pkg.pendingEdit) {
    pkg.pendingEdit = null; // the approved version stays public
    pkg.reviewNote = note;
    notify(s, pkg.organizerId, "Edit not approved", `${pkg.content.name}: ${note}`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  throw new RuleError("Nothing is waiting for approval on this package.");
}

// ── reports and disputes ───────────────────────────────────────────────────

export function createReport(
  state: DbState,
  input: { reporterId: string; packageId?: string; bookingId?: string; reason: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  if (!input.packageId && !input.bookingId) throw new RuleError("Choose what you are reporting.");
  if (input.reason.trim().length < 10) throw new RuleError("Describe what happened in at least a sentence.");
  if (input.bookingId) {
    const b = bookingOf(s, input.bookingId);
    const pkg = packageOf(s, b.packageId);
    if (b.travelerId !== input.reporterId && pkg.organizerId !== input.reporterId) throw new RuleError("You can only report your own bookings.");
    if (input.packageId && input.packageId !== b.packageId) throw new RuleError("This booking is not for the trip you are reporting.");
  }
  if (input.packageId) packageOf(s, input.packageId);
  s.reports.unshift({
    id: nextId(s, "rp"),
    packageId: input.packageId ?? (input.bookingId ? bookingOf(s, input.bookingId).packageId : null),
    bookingId: input.bookingId ?? null,
    reporterId: input.reporterId,
    reason: input.reason.trim(),
    status: "open",
    createdAt: iso(now),
  });
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "New report", input.reason.trim().slice(0, 80), "/admin/reports", now);
  // A traveler's dispute about a booking: tell the organizer, who may reply once before the admin decides.
  const other = disputeOtherParty(s, s.reports[0]);
  if (other && other === bookingOwnerOrganizer(s, s.reports[0]))
    notify(s, other, "A traveler filed a dispute about a booking", "You can give your side once. An admin will read both.", "/organizer/disputes", now);
  return s;
}

/** The organizer of a booking dispute, or null for a listing report. */
function bookingOwnerOrganizer(s: DbState, r: Report): string | null {
  if (!r.bookingId) return null;
  return packageOf(s, bookingOf(s, r.bookingId).packageId).organizerId;
}

/** The person on the other side of a booking report: the organizer if a traveler filed it, else the traveler. */
function disputeOtherParty(s: DbState, r: Report): string | null {
  if (!r.bookingId) return null;
  const b = bookingOf(s, r.bookingId);
  const org = packageOf(s, b.packageId).organizerId;
  return r.reporterId === b.travelerId ? org : r.reporterId === org ? b.travelerId : null;
}

/** The organizer answers a traveler's dispute once, before the admin resolves it. */
export function replyToReport(
  state: DbState,
  input: { reportId: string; organizerId: string; text: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  const r = must(s.reports.find((x) => x.id === input.reportId), "Report not found.");
  if (!r.bookingId || bookingOwnerOrganizer(s, r) !== input.organizerId || disputeOtherParty(s, r) !== input.organizerId)
    throw new RuleError("You can only reply to a dispute about your own booking.");
  if (r.status === "resolved") throw new RuleError("This dispute is already resolved.");
  if (r.organizerReply) throw new RuleError("You already replied to this dispute.");
  const text = input.text.trim();
  if (text.length < 10) throw new RuleError("Write your side in at least a sentence.");
  if (text.length > 1000) throw new RuleError("Keep your reply under 1,000 characters.");
  r.organizerReply = text;
  r.organizerRepliedAt = iso(now);
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Organizer replied to a dispute", text.slice(0, 80), "/admin/reports", now);
  return s;
}

export function resolveReport(state: DbState, input: { adminId: string; reportId: string; resolution: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const r = must(s.reports.find((x) => x.id === input.reportId), "Report not found.");
  if (r.status === "resolved") throw new RuleError("This report is already resolved.");
  if (!input.resolution.trim()) throw new RuleError("Write a resolution note.");
  r.status = "resolved";
  r.resolution = input.resolution.trim();
  r.resolvedAt = iso(now);
  const reporter = s.users.find((u) => u.id === r.reporterId);
  // Take the reporter to the booking itself, where the outcome now shows too.
  const reporterHref = r.bookingId && reporter?.role === "traveler" ? `/bookings/${r.bookingId}` : "/notifications";
  notify(s, r.reporterId, "Your report was resolved", r.resolution, reporterHref, now);
  const other = disputeOtherParty(s, r);
  if (other) {
    const otherIsTraveler = s.users.find((u) => u.id === other)?.role === "traveler";
    notify(s, other, "A dispute about your booking was resolved", r.resolution, otherIsTraveler && r.bookingId ? `/bookings/${r.bookingId}` : "/organizer/disputes", now);
  }
  return s;
}

// ── reviews ────────────────────────────────────────────────────────────────

export function submitReview(
  state: DbState,
  input: { bookingId: string; travelerId: string; rating: number; text: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (b.status !== "completed") throw new RuleError("You can review a trip after it is completed.");
  if (s.reviews.some((r) => r.bookingId === b.id)) throw new RuleError("You already reviewed this trip.");
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new RuleError("Choose a rating from 1 to 5.");
  const text = input.text.trim();
  if (text.length > 1000) throw new RuleError("Keep your review under 1,000 characters.");
  s.reviews.unshift({
    id: nextId(s, "rv"),
    bookingId: b.id,
    packageId: pkg.id,
    travelerId: input.travelerId,
    rating: input.rating,
    text,
    createdAt: iso(now),
  });
  notify(s, pkg.organizerId, "New review", `${input.rating} out of 5 for ${pkg.content.name}.`, "/organizer/reviews", now);
  return s;
}

// ── messages ───────────────────────────────────────────────────────────────

export const dmChannel = (packageId: string, travelerId: string) => `dm:${packageId}:${travelerId}`;
export const groupChannel = (packageId: string) => `group:${packageId}`;

export function sendMessage(state: DbState, input: { channel: string; authorId: string; text: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const text = input.text.trim();
  if (!text) throw new RuleError("Write a message first.");
  if (text.length > 2000) throw new RuleError("Keep messages under 2,000 characters.");
  const author = must(s.users.find((u) => u.id === input.authorId), "Account not found.");
  const [kind, packageId, travelerId] = input.channel.split(":");

  if (kind === "dm" && packageId && travelerId) {
    const pkg = packageOf(s, packageId);
    const isOrganizer = author.id === pkg.organizerId;
    const isTraveler = author.id === travelerId && author.role === "traveler";
    if (!isOrganizer && !isTraveler) throw new RuleError("You are not part of this conversation.");
    s.messages.push({ id: nextId(s, "m"), channel: input.channel, authorId: author.id, text, createdAt: iso(now) });
    const to = isOrganizer ? travelerId : pkg.organizerId;
    const href = isOrganizer ? `/messages?thread=${encodeURIComponent(input.channel)}` : `/organizer/messages?thread=${encodeURIComponent(input.channel)}`;
    notify(s, to, `New message from ${author.name}`, `${pkg.content.name}: ${text.slice(0, 80)}`, href, now);
    return s;
  }

  if (kind === "group" && packageId) {
    const pkg = packageOf(s, packageId);
    const isOrganizer = author.id === pkg.organizerId;
    const isJoiner = s.bookings.some(
      (b) => b.packageId === packageId && b.travelerId === author.id && (b.status === "confirmed" || b.status === "completed"),
    );
    if (!isOrganizer && !isJoiner) throw new RuleError("Only confirmed joiners and the organizer can post in the group.");
    s.messages.push({ id: nextId(s, "m"), channel: input.channel, authorId: author.id, text, createdAt: iso(now) });
    return s;
  }

  throw new RuleError("Unknown conversation.");
}

export function markNotificationRead(state: DbState, input: { id: string; userId: string }): DbState {
  return {
    ...state,
    notifications: state.notifications.map((n) => (n.id === input.id && n.userId === input.userId ? { ...n, read: true } : n)),
  };
}

export { bookingBalance, bookingTotal };
