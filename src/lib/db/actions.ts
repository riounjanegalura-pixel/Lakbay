import {
  HOLD_MS,
  liveBookingOnTrip,
  bookingBalance,
  bookingTotal,
  bookingDown,
  derivePaymentStatus,
  endOfDay,
  daysUntil,
  datesChanged,
  isOverdue,
  lateReview,
  lateGroup,
  lateGroupReview,
  MIN_ALERT_DAYS,
  nextRequiredPayment,
  nowOf,
  bookingRefundEligibility,
  isOpenRefund,
  refundSender,
  refundTermsOf,
  validRefundDays,
  slotsLeft,
  seatShortfall,
  startOfDay,
  verifiedPaid,
  canOrganizerCancelOverdue,
  balanceForfeited,
  canReschedule,
  canAnswerDateChange,
  holdPaused,
  qrPending,
  manilaDate,
  missingForPublish,
  needsApproval,
  slotsTaken,
  gcashNumber,
  ageOn,
  balanceDueFor,
  seatPrice,
  ageBand,
  daysBefore,
  minimumStatus,
  BALANCE_DAYS,
  SWAP_CLOSE_DAYS,
  LAKBAY_CUT,
  heldAmount,
  payMongoNeedsNoNumber,
  creditPreview,
  releaseRefusal,
  ticketRefusal,
  SELF_SENT_TICKET,
  QR_HOLD_MS,
  spendableCredits,
  CREDIT_DAYS,
  rebookWindow,
  refundAfterFee,
  feePercent,
} from "./rules";
import { closeTrips } from "./selectors";
import { formatDate, formatDateRange, formatTime } from "../format";
import {
  RuleError,
  type Booking,
  type Credit,
  type DbState,
  type EmergencyContact,
  type Package,
  type PackageContent,
  type Payment,
  type PaymentMethod,
  type PaymentPlan,
  type Refund,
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

/** Set only while an action wrapped by stableIds runs: its salt and how many ids of each prefix it has made. */
let idRun: { salt: string; counts: Map<string, number> } | null = null;

/**
 * Inside stableIds: `prefix_<salt>` for the first id of a prefix, then `prefix_<salt>_2`, ...
 * The salt starts with a letter, so it never equals an older all-digit id like `bk_1119`.
 * Outside (tests, reconcile from load, tick or sync): `prefix_<seq>_<random>`, so two devices working from
 * the same data never name different records alike. Older ids stay as they are. `seq` counts up either way.
 */
function nextId(s: DbState, prefix: string): string {
  s.seq += 1;
  if (!idRun) return `${prefix}_${s.seq}_${Math.random().toString(36).slice(2, 7)}`;
  const n = (idRun.counts.get(prefix) ?? 0) + 1;
  idRun.counts.set(prefix, n);
  return n === 1 ? `${prefix}_${idRun.salt}` : `${prefix}_${idRun.salt}_${n}`;
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const ALNUM = `${LETTERS}0123456789`;

/** 10 random characters (about 51 bits), lowercase letters and digits, the first a letter. */
function newSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b, i) => (i === 0 ? LETTERS[b % LETTERS.length] : ALNUM[b % ALNUM.length])).join("");
}

/**
 * Wrap an action so the ids it creates come from one random salt, made now, instead of `seq`.
 * Every run of the wrapper, including a replay on newer shared data, then names what it creates
 * the same way, and two wrapped actions (on this device or another) never pick the same ids.
 * The salt is also the change's id for sharing (`salt` on the wrapper, see `once` in sync.ts).
 */
export function stableIds<R>(fn: (s: DbState) => R): ((s: DbState) => R) & { salt: string } {
  const salt = newSalt();
  const run = (s: DbState) => {
    const outer = idRun;
    idRun = { salt, counts: new Map() };
    try {
      return fn(s);
    } finally {
      idRun = outer; // also when the action is refused
    }
  };
  return Object.assign(run, { salt });
}

function iso(d: Date): string {
  return d.toISOString();
}

function notify(s: DbState, userId: string, title: string, body: string, href: string, now: Date) {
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

/** One unread notice per conversation: it counts up, takes the latest words and moves to the top. */
function notifyMessage(s: DbState, userId: string, from: string, body: string, href: string, now: Date) {
  const had = s.notifications.find((n) => n.userId === userId && n.href === href && !n.read);
  const count = had ? (had.count ?? 1) + 1 : 1;
  if (had) s.notifications = s.notifications.filter((n) => n !== had);
  notify(s, userId, count > 1 ? `${count} new messages from ${from}` : `New message from ${from}`, body, href, now);
  if (count > 1) s.notifications[0].count = count;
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
  let s = clone(state);
  let changed = false;
  /** Moved bookings whose difference was not paid: they go back to the date they came from, if it still has room. */
  const putBack: { expiredId: string; fundIds: string[] }[] = [];

  for (const b of s.bookings) {
    // A change waiting on a booking that is no longer confirmed can't be decided: drop it with its ID.
    if (b.swap && b.status !== "confirmed") {
      delete b.swap;
      changed = true;
    }
    const pkg = s.packages.find((p) => p.id === b.packageId);
    if (!pkg) continue;

    // Money verified after departure waits for an admin: nothing expires, forfeits or refunds by itself meanwhile.
    const reviewWaiting = s.payments.some((p) => p.bookingId === b.id && p.lateReview && !p.lateReview.reviewedAt);
    // A decided review already settled what happens to that money: no balance forfeit or overdue notice after it.
    const reviewed = s.payments.some((p) => p.bookingId === b.id && p.lateReview);
    const qrWaiting = !!b.qr && now.getTime() - new Date(b.qr.createdAt).getTime() < QR_HOLD_MS;
    if (b.status === "awaiting_payment" && b.holdExpiresAt && !holdPaused(b, now) && !qrWaiting && !reviewWaiting) {
      if (new Date(b.holdExpiresAt).getTime() <= now.getTime()) {
        const why = "No payment arrived within 24 hours.";
        b.status = "expired";
        delete b.swap; // the new joiner's ID is only kept while a change can still be decided
        b.holdExpiresAt = null;
        b.holdReason = null;
        log(b, "expired", "system", now, why);
        if (b.rebookedFrom) putBack.push({ expiredId: b.id, fundIds: s.payments.filter((p) => p.bookingId === b.id && p.method === "fund" && p.status === "verified" && p.fundId).map((p) => p.fundId!) });
        returnCredit(s, b, now);
        const owed = verifiedPaid(s.payments, b.id) > 0 ? approveFullRefund(s, b, { reason: "Booking was not completed", decisionNote: "The rest did not arrive in time." }, now) : 0;
        notify(s, b.travelerId, "Booking expired", `${pkg.content.name}: ${why}${owed > 0 ? " What you paid will be refunded in full." : ""}`, `/bookings/${b.id}`, now);
        changed = true;
      }
    }

    // New dates nobody answered close on the new start day (the moment the pauses end and answering stops).
    const dc = b.dateChange;
    if (dc?.status === "open" && !canAnswerDateChange(b, now)) {
      dc.status = "lapsed";
      changed = true;
      // Only a booking still on the trip needs telling; an expired or cancelled one already was.
      if (b.status === "awaiting_payment" || b.status === "confirmed") {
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
          `/organizer/departures/${pkg.id}`,
          now,
        );
      }
    }

    if (
      b.status === "confirmed" &&
      now.getTime() > endOfDay(pkg.content.endDate).getTime() &&
      verifiedPaid(s.payments, b.id) >= bookingTotal(b) &&
      !s.payments.some((p) => p.bookingId === b.id && p.status === "submitted") &&
      !s.refunds.some((r) => r.bookingId === b.id && (isOpenRefund(r)))
    ) {
      b.status = "completed";
      delete b.swap; // the new joiner's ID is only kept while a change can still be decided
      log(b, "completed", "system", now);
      notify(s, b.travelerId, "Trip completed", `How was ${pkg.content.name}? You can leave a review.`, `/bookings/${b.id}/review`, now);
      changed = true;
    }

    // While the organizer is suspended the traveler may be waiting to see: no forfeit, no chasing.
    if (isSuspended(s, pkg.organizerId) || reviewWaiting) continue;
    const payments = s.payments.filter((p) => p.bookingId === b.id);
    // A week before departure an unpaid balance cancels the booking: the down payment is not refundable, and the
    // seat stays empty because there is no time left to sell it again.
    if (!reviewed && pkg.status === "published" && balanceForfeited(b, payments, s.refunds, pkg.content.startDate, now)) {
      b.status = "cancelled";
      delete b.swap; // the new joiner's ID is only kept while a change can still be decided
      b.seatsKept = true;
      b.cancelKind = "overdue";
      b.holdExpiresAt = null;
      b.holdReason = null;
      b.reason = "The balance was not paid a week before departure.";
      log(b, "cancelled", "system", now, b.reason);
      notify(s, b.travelerId, "Booking cancelled", `${pkg.content.name}: the balance was not paid a week before departure. The down payment is not refundable under the payment terms.`, `/bookings/${b.id}`, now);
      notify(s, pkg.organizerId, "Booking cancelled for an unpaid balance", `A joiner on ${pkg.content.name} did not pay the balance a week before departure. Their down payment is kept and the ${b.seats === 1 ? "seat stays" : "seats stay"} empty.`, `/organizer/departures/${pkg.id}`, now);
      refreshPayment(s, b);
      changed = true;
      continue;
    }
    // The trip ended with money still owed: the joiner who went is done, one who did not loses the down payment.
    if (
      b.status === "confirmed" &&
      now.getTime() > endOfDay(pkg.content.endDate).getTime() &&
      verifiedPaid(payments, b.id) < bookingTotal(b) &&
      !payments.some((p) => p.status === "submitted") &&
      !s.refunds.some((r) => r.bookingId === b.id && isOpenRefund(r))
    ) {
      // A decided late-payment review already settled the money: the booking just completes, never the overdue forfeit.
      const went = reviewed || !!b.checkedIn?.length;
      b.status = went ? "completed" : "cancelled";
      delete b.swap; // the new joiner's ID is only kept while a change can still be decided
      if (!went) {
        b.seatsKept = true;
        b.cancelKind = "overdue";
        b.reason = "The trip ended with the balance unpaid.";
      }
      log(b, went ? "completed" : "cancelled", "system", now, b.reason);
      notify(s, b.travelerId, went ? "Trip completed" : "Booking cancelled", reviewed ? `${pkg.content.name}: the trip has ended.` : `${pkg.content.name}: the trip ended with a balance unpaid.`, `/bookings/${b.id}`, now);
      refreshPayment(s, b);
      changed = true;
      continue;
    }
    if (!reviewed && isOverdue(b, payments, now) && !b.overdueNotifiedAt) {
      b.overdueNotifiedAt = iso(now);
      log(b, "overdue", "system", now, "Balance is past its due date.");
      notify(s, b.travelerId, "Balance overdue", `${pkg.content.name}: pay your balance now.`, `/bookings/${b.id}/pay`, now);
      notify(s, pkg.organizerId, "Balance overdue", `A joiner on ${pkg.content.name} is past the balance due date.`, `/organizer/requests`, now);
      changed = true;
    }
  }

  // A receipt nobody checked by departure day: remind the admins, once per receipt.
  for (const p of s.payments) {
    if (p.status !== "submitted" || p.staleNotifiedAt) continue;
    const b = s.bookings.find((x) => x.id === p.bookingId);
    const pkg = b && s.packages.find((x) => x.id === b.packageId);
    if (!b || !pkg || b.status === "cancelled" || b.status === "expired" || b.status === "declined") continue;
    if (now.getTime() < startOfDay(pkg.content.startDate).getTime()) continue;
    p.staleNotifiedAt = iso(now);
    for (const u of s.users.filter((x) => x.role === "admin"))
      notify(s, u.id, "Receipt still unchecked", `${pkg.content.name}: ${b.travelerNames[0]}'s receipt was not checked before departure day.`, "/admin/receipts", now);
    changed = true;
  }

  // Credit about to expire is mentioned once.
  const today = manilaDate(now);
  const soon = daysBefore(today, -30);
  for (const f of s.credits ?? []) {
    if (f.remindedAt || f.amount <= 0 || f.expiresOn < today || f.expiresOn > soon) continue;
    f.remindedAt = iso(now);
    notify(s, f.travelerId, "Lakbay credit expires soon", `₱${f.amount.toLocaleString("en-PH")} of Lakbay credit is usable until ${formatDate(f.expiresOn, { month: "short", day: "numeric", year: "numeric" })}.`, "/wallet", now);
    changed = true;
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
      notify(s, b.travelerId, "Balance due soon", `${pkg.content.name}: pay ₱${(bookingTotal(b) - paid).toLocaleString("en-PH")} by ${formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}.`, `/bookings/${b.id}/pay`, now);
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
    const taken = minimumStatus(pkg, s.bookings, s.payments).taken;
    if (d >= 1 && d <= MIN_ALERT_DAYS && taken < min) {
      pkg.minAlertAt = iso(now);
      notify(
        s,
        pkg.organizerId,
        "Minimum joiners not reached",
        `${pkg.content.name} leaves in ${d} day${d === 1 ? "" : "s"} with ${taken} of ${min} paid joiners needed. Move the date, or cancel the departure with full refunds.`,
        "/organizer/departures",
        now,
      );
      changed = true;
    }
  }

  for (const pb of putBack) {
    try {
      s = putBackOnOldDate(s, pb.expiredId, pb.fundIds, now);
    } catch {
      // The old date filled or closed meanwhile: the money stays as Lakbay credit, as the screen said.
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
  /** Birth date (YYYY-MM-DD) of each traveler, same order as the names. Blank is fine for joiners 2 and up on a trip with no child or infant price. */
  travelerBirthdates: string[];
  /** The booking form always sends it. */
  emergencyContact?: EmergencyContact;
  /** Older callers only: the refund GCash number is now asked when cash is owed back (see setRefundGcash). */
  refundGcash?: string;
  plan: PaymentPlan;
  /** The traveler ticked that Lakbay is not responsible if they miss a trip close to another. */
  acknowledgedCloseTrips?: boolean;
  /** Spend the traveler's Lakbay credit on this booking, oldest first, as soon as it is made. Default true. */
  useCredit?: boolean;
  /** The price the traveler saw. If it changed since (an approved edit), the request is refused so nobody is booked at a price they did not see. */
  expectedPricePerSeat?: number;
  expectedDownPaymentPerSeat?: number;
  expectedChildPricePerSeat?: number | null;
  expectedInfantPricePerSeat?: number | null;
}

export function requestBooking(state: DbState, input: RequestBookingInput, now = nowOf(state)): { state: DbState; bookingId: string } {
  const s = clone(state);
  const pkg = packageOf(s, input.packageId);
  const c = pkg.content;
  const seats = input.travelerNames.length;
  const requester = s.users.find((u) => u.id === input.travelerId);
  if (!requester || requester.role !== "traveler") throw new RuleError("Only travelers can book a seat.");
  if (requester.suspended) throw new RuleError(TRAVELER_SUSPENDED);

  if (liveBookingOnTrip(s.bookings, input.travelerId, pkg.id))
    throw new RuleError("You already have a booking on this trip. To add people, cancel it and book again.");
  if (pkg.status !== "published") throw new RuleError("This trip is not open for booking.");
  if (isSuspended(s, pkg.organizerId)) throw new RuleError(SUSPENDED);
  if (
    (input.expectedPricePerSeat !== undefined && input.expectedPricePerSeat !== c.pricePerSeat) ||
    (input.expectedDownPaymentPerSeat !== undefined && input.expectedDownPaymentPerSeat !== c.downPaymentPerSeat) ||
    (input.expectedChildPricePerSeat !== undefined && input.expectedChildPricePerSeat !== (c.childPricePerSeat ?? null)) ||
    (input.expectedInfantPricePerSeat !== undefined && input.expectedInfantPricePerSeat !== (c.infantPricePerSeat ?? null))
  )
    throw new RuleError("The price changed while you were booking. Review the new price, then book again.");
  if (now.getTime() >= startOfDay(c.startDate).getTime()) throw new RuleError("This trip has already started.");
  if (seats < 1) throw new RuleError("Add at least one joiner.");
  if (input.travelerNames.some((n) => n.trim().length < 2)) throw new RuleError("Enter every traveler's full name.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
  const agePriced = c.childPricePerSeat !== undefined || c.infantPricePerSeat !== undefined;
  if (
    input.travelerBirthdates.length !== seats ||
    input.travelerBirthdates.some(
      (d, i) => !(d === "" && i > 0 && !agePriced) && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || d > today || d < "1900-01-01"),
    )
  )
    throw new RuleError("Enter every traveler's birth date.");
  if ((ageOn(input.travelerBirthdates[0], today) ?? 0) < 18) throw new RuleError("The person booking must be 18 or older.");
  const contact = input.emergencyContact && { name: input.emergencyContact.name.trim(), phone: input.emergencyContact.phone.trim() };
  if (contact && contact.name.length < 2) throw new RuleError("Enter the emergency contact's name and phone number.");
  if (contact && !gcashNumber(contact.phone)) throw new RuleError(PHONE_ERROR);
  const refundGcash = input.refundGcash === undefined ? undefined : gcashNumber(input.refundGcash);
  if (refundGcash === null) throw new RuleError("Enter your GCash number for refunds, like +63 917 123 4567.");
  const free = slotsLeft(pkg, s.bookings, s.payments);
  if (free === 0) throw new RuleError("This trip is full.");
  if (seats > free) throw new RuleError(`Only ${free} slot${free === 1 ? "" : "s"} left.`);
  if (!input.acknowledgedCloseTrips && closeTrips(s, input.travelerId, pkg.id).length)
    throw new RuleError("Another of your trips is very close to this one. Tick the box to say you have seen it.");
  if (input.plan === "down_plus_balance") {
    if (now.getTime() > endOfDay(balanceDueFor(c)).getTime())
      throw new RuleError(`Full payment is due ${BALANCE_DAYS} days before departure and that date has passed. Pay in full.`);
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
    ...(refundGcash ? { refundGcash } : {}),
    plan: input.plan,
    status: "awaiting_payment",
    paymentStatus: "unpaid",
    pricePerSeat: c.pricePerSeat,
    downPaymentPerSeat: c.downPaymentPerSeat,
    ...(c.childPricePerSeat !== undefined || c.infantPricePerSeat !== undefined
      ? { seatPrices: input.travelerBirthdates.map((d) => seatPrice(c, d)) }
      : {}),
    balanceDueDate: balanceDueFor(c),
    refundTerms: refundTermsOf(c),
    holdExpiresAt: iso(new Date(now.getTime() + HOLD_MS)),
    holdReason: "receipt_upload",
    createdAt: iso(now),
    timeline: [],
  };
  log(b, "requested", "traveler", now);
  s.bookings.push(b);
  const credits = input.useCredit === false ? [] : spendableCredits(s, input.travelerId, now);
  const rest = credits.length ? applyCredit(s, b, credits, now) : null;
  if (rest === 0) {
    notify(s, b.travelerId, "Booking confirmed", `${c.name}: your Lakbay credit covered the first payment.`, `/bookings/${b.id}`, now);
    notify(s, pkg.organizerId, "Joiner confirmed", `${c.name}: ${b.travelerNames[0]} paid with Lakbay credit.`, "/organizer/departures", now);
  } else if (rest !== null)
    notify(s, b.travelerId, "Pay the rest within 24 hours", `${c.name}: your Lakbay credit paid part of it. Pay the remaining ₱${rest.toLocaleString("en-PH")} within 24 hours, by ${formatDate(b.holdExpiresAt!, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`, `/bookings/${b.id}/pay`, now);
  refreshPayment(s, b);
  return { state: s, bookingId: b.id };
}

/**
 * Spends Lakbay credit on a new booking, oldest first, up to its total: one verified "fund" payment per credit used.
 * Returns what is still needed to confirm.
 */
function applyCredit(s: DbState, b: Booking, credits: Credit[], now: Date): number {
  const needed = b.plan === "full" ? bookingTotal(b) : bookingDown(b);
  let left = bookingTotal(b);
  let used = 0;
  for (const credit of credits) {
    if (left <= 0) break;
    const take = Math.min(credit.amount, left);
    if (take <= 0) continue;
    credit.amount -= take;
    left -= take;
    used += take;
    s.payments.push({
      id: nextId(s, "pay"),
      bookingId: b.id,
      kind: b.plan === "full" ? "full" : "down",
      amount: take,
      method: "fund",
      fundId: credit.id,
      receiptName: "Lakbay credit",
      receiptData: null,
      status: "verified",
      submittedAt: iso(now),
      decidedAt: iso(now),
    });
  }
  log(b, "receipt_verified", "system", now, "Paid with Lakbay credit.");
  if (used >= needed) {
    b.status = "confirmed";
    b.holdExpiresAt = null;
    b.holdReason = null;
  }
  return Math.max(0, needed - used);
}

/** Puts money back on a credit. One that expired while the money was away gets 7 more days. */
function giveBack(credit: Credit, amount: number, now: Date) {
  credit.amount += amount;
  if (credit.expiresOn < manilaDate(now)) credit.expiresOn = addDays(manilaDate(now), 7);
}

/** A booking that never got confirmed gives its Lakbay credit back (as credit, not as cash). Returns how much. */
function returnCredit(s: DbState, b: Booking, now: Date): number {
  let back = 0;
  for (const p of s.payments.filter((x) => x.bookingId === b.id && x.method === "fund" && x.status === "verified")) {
    const credit = s.credits?.find((f) => f.id === p.fundId);
    if (!credit) continue;
    giveBack(credit, p.amount, now);
    back += p.amount;
    p.status = "rejected";
    p.rejectReason = "Returned to your Lakbay credit.";
  }
  return back;
}

// ── payments ───────────────────────────────────────────────────────────────

export interface SubmitReceiptInput {
  bookingId: string;
  travelerId: string;
  method: PaymentMethod;
  referenceNumber: string;
  receiptName: string;
  receiptData: string | null;
}

/**
 * One transfer, one claim: only the letters and digits count, whatever their case or width.
 * Invisible characters go first: some (Hangul fillers) count as letters but show nothing.
 */
const referenceChars = (reference: string) =>
  reference
    .normalize("NFKC")
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
const referenceKey = (reference: string) => referenceChars(reference).toUpperCase();

/** The transfer behind this receipt already counts as another payment (the same reference number). */
export const transferCounted = (payments: Payment[], p: Payment) => {
  const key = referenceKey(p.referenceNumber ?? "");
  return !!key && payments.some((x) => x.id !== p.id && x.status !== "rejected" && referenceKey(x.referenceNumber ?? "") === key);
};

/**
 * GCash references use A-Z and 0-9 only: anything else (Cyrillic look-alikes, other digits) is refused.
 * Checked before upper-casing, which would turn some other letters (dotless ı, ß) into A-Z.
 */
const isPlainReference = (reference: string) => /^[A-Za-z0-9]*$/.test(referenceChars(reference));

/** The next amount this traveler can pay on this booking right now. Throws when they can't. */
function payable(s: DbState, b: Booking, travelerId: string) {
  if (b.travelerId !== travelerId) throw new RuleError("This is not your booking.");
  if (b.status === "expired") throw new RuleError("This booking expired: no payment arrived within 24 hours. Book the trip again.");
  if (s.refunds.some((r) => r.bookingId === b.id && (isOpenRefund(r))))
    throw new RuleError("A refund is open on this booking, so no more payments can be sent.");
  if (b.dateChange?.status === "open")
    throw new RuleError("The trip dates changed. Accept the new dates, or cancel, before you pay.");
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  // The decision on money verified after departure settles the booking: nothing more is taken until it is made.
  if (payments.some((p) => p.lateReview && !p.lateReview.reviewedAt))
    throw new RuleError("Lakbay is deciding on a payment verified after departure. You can pay again once it is decided.");
  const next = nextRequiredPayment(b, payments);
  if (!next) throw new RuleError("Nothing left to pay on this booking.");
  if (payments.some((p) => p.status === "submitted")) throw new RuleError("A receipt is already waiting for review.");
  return next;
}

/** A booking takes its seats only when money comes in. Null when its seats fit (or it already holds them), else the free seats. */
function seatRoom(s: DbState, b: Booking): number | null {
  return seatShortfall(packageOf(s, b.packageId), b, s.bookings, s.payments);
}

/** Starting a new payment is refused when the booking no longer fits. */
function assertRoom(s: DbState, b: Booking) {
  const room = seatRoom(s, b);
  if (room !== null)
    throw new RuleError(
      room === 0
        ? "This trip is full, so this booking can't be paid. Don't send any money."
        : `Only ${room} slot${room === 1 ? "" : "s"} left on this trip, fewer than this booking's ${b.seats}. Don't send any money.`,
    );
}

/** The trip filled before this booking's money came in: it closes and takes no seat. What arrives is owed back in full. */
function closeAsFull(b: Booking, now: Date) {
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.cancelKind = "full";
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = "The trip filled up before your payment arrived.";
  log(b, "cancelled", "system", now, b.reason);
}

// ── traveler: pay by QR ────────────────────────────────────────────────────

/** Keeps the code PayMongo just made, so it survives a reload and anyone's browser can check on it. */
export function startQrPayment(state: DbState, input: { bookingId: string; travelerId: string; intentId: string; image: string; test?: boolean; testUrl?: string }, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const next = payable(s, b, input.travelerId);
  assertRoom(s, b);
  if (qrPending(b, now)) throw new RuleError("A QR code is already waiting on this booking.");
  b.qr = { intentId: input.intentId, kind: next.kind, amount: next.amount, image: input.image, test: input.test, testUrl: input.testUrl, createdAt: iso(now) };
  return s;
}

/** The code expired or the payment failed: nothing was paid, and the clock runs again. */
export function dropQrPayment(state: DbState, input: { bookingId: string; intentId: string }): DbState {
  if (!attemptOf(state, input)) return state;
  const s = clone(state);
  forgetAttempt(bookingOf(s, input.bookingId), input.intentId);
  return s;
}

/** The traveler wants another way to pay. The first one stays watched, so money paid on it is still recorded. */
export function setAsideQrPayment(state: DbState, input: { bookingId: string; intentId: string }): DbState {
  if (state.bookings.find((b) => b.id === input.bookingId)?.qr?.intentId !== input.intentId) return state;
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  b.droppedQr = [...(b.droppedQr ?? []), b.qr!];
  delete b.qr;
  return s;
}

/** The booking's waiting or set-aside attempt with this intent. */
function attemptOf(state: DbState, input: { bookingId: string; intentId: string }) {
  const b = state.bookings.find((x) => x.id === input.bookingId);
  return [b?.qr, ...(b?.droppedQr ?? [])].find((q) => q?.intentId === input.intentId);
}

function forgetAttempt(b: Booking, intentId: string) {
  if (b.qr?.intentId === intentId) delete b.qr;
  if (b.droppedQr) b.droppedQr = b.droppedQr.filter((q) => q.intentId !== intentId);
}

/**
 * PayMongo says the code was paid. Safe to call more than once: only the booking's waiting code counts.
 * Money for a booking that is no longer on, or more than was owed, is queued to go back.
 */
export function settleQrPayment(state: DbState, input: { bookingId: string; intentId: string; paymentId: string }, now = nowOf(state)): DbState {
  const waiting = attemptOf(state, input);
  if (!waiting || state.payments.some((p) => p.intentId === input.intentId)) return state;
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  // Checked before this money counts: the trip may have filled while the code waited.
  const full = b.status === "awaiting_payment" && seatRoom(s, b) !== null;
  forgetAttempt(b, input.intentId);
  const p: Payment = {
    id: nextId(s, "pay"),
    bookingId: b.id,
    kind: waiting.kind,
    amount: waiting.amount,
    method: "qr",
    intentId: input.intentId,
    test: waiting.test,
    referenceNumber: input.paymentId,
    receiptName: "GCash QR payment",
    receiptData: null,
    status: "submitted",
    submittedAt: iso(now),
  };
  s.payments.push(p);
  // A backup receipt for the same money is no longer needed.
  for (const other of s.payments.filter((x) => x.bookingId === b.id && x.status === "submitted" && x !== p)) {
    other.status = "rejected";
    other.rejectReason = "Paid by QR instead, so this receipt is not needed.";
    other.decidedAt = iso(now);
  }

  if (b.status !== "awaiting_payment" && b.status !== "confirmed") {
    p.status = "verified";
    p.decidedAt = iso(now);
    log(b, "receipt_verified", "system", now, "Paid by QR.");
    oweBack(s, b, p.amount, "Paid after the booking had ended", now);
    notify(s, b.travelerId, "Payment received", `${pkg.content.name}: your payment arrived after the booking had ended. It will be refunded.`, `/bookings/${b.id}`, now);
    refreshPayment(s, b);
    return s;
  }

  // The trip filled while the code waited: the booking closes and takes no seat, and all of the money is owed back.
  if (full) {
    p.status = "verified";
    p.decidedAt = iso(now);
    log(b, "receipt_verified", "system", now, "Paid by QR.");
    closeAsFull(b, now);
    oweBack(s, b, p.amount, "The trip filled up before the payment arrived", now);
    notify(s, b.travelerId, "Trip full, payment to be refunded", `${pkg.content.name}: the trip filled up before your payment arrived, so your booking was closed. All ₱${p.amount.toLocaleString("en-PH")} will be refunded.`, `/bookings/${b.id}`, now);
    refreshPayment(s, b);
    return s;
  }

  settle(s, b, pkg, p, p.amount, now, { actor: "system", note: "Paid by GCash QR." });
  const extra = verifiedPaid(s.payments, b.id) - bookingTotal(b);
  if (extra > 0 && b.status === "confirmed") {
    oweBack(s, b, extra, "Paid more than the price", now, true);
    refreshPayment(s, b);
  }
  return s;
}

/** Queues exactly `amount` to go back, on top of any refund already open. */
function oweBack(s: DbState, b: Booking, amount: number, reason: string, now: Date, keepsBooking = false) {
  const open = s.refunds.find((r) => r.bookingId === b.id && isOpenRefund(r));
  if (open) {
    open.amount += amount;
    open.mandatory = true;
  } else {
    s.refunds.push({ id: nextId(s, "rf"), bookingId: b.id, amount, reason, origin: "organizer", status: "approved", requestedAt: iso(now), decidedAt: iso(now), decisionNote: reason, mandatory: true, ...(keepsBooking ? { keepsBooking } : {}) });
  }
  log(b, "refund_approved", "system", now, `${reason}. Owed back.`);
  notifyRefundSender(s, b, now);
}

export function submitReceipt(state: DbState, input: SubmitReceiptInput, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  const next = payable(s, b, input.travelerId);
  const referenceNumber = input.referenceNumber?.trim();
  const key = referenceKey(referenceNumber ?? "");
  if (!key) throw new RuleError("Enter the reference number on your receipt.");
  if (!isPlainReference(referenceNumber ?? ""))
    throw new RuleError("Type the reference number using only the letters A to Z and the digits 0 to 9, as shown on your receipt.");
  if (s.payments.some((p) => p.status !== "rejected" && referenceKey(p.referenceNumber ?? "") === key))
    throw new RuleError("This reference number is already on another payment. Check the number on your receipt. If it is correct, report a problem from your booking page so Lakbay can check it.");
  if (!input.receiptName) throw new RuleError("Attach your receipt.");
  // The money may already be sent: the receipt is still taken, so there is a record to refund once it is checked.
  const full = seatRoom(s, b) !== null;

  const p: Payment = {
    id: nextId(s, "pay"),
    bookingId: b.id,
    kind: next.kind,
    amount: next.amount,
    method: input.method,
    referenceNumber,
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
  if (full) {
    closeAsFull(b, now);
    notify(s, b.travelerId, "Trip full, receipt to be refunded", `${pkg.content.name}: the trip filled up before your payment, so your booking was closed and takes no seat. Lakbay will check your receipt and refund all of it once it is verified.`, `/bookings/${b.id}`, now);
  }
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Receipt to check", `${pkg.content.name}: a traveler uploaded a receipt.${full ? " The trip was full, so the booking closed: if the money arrived, it is refunded in full." : ""}`, "/admin/receipts", now);
  refreshPayment(s, b);
  return s;
}

/** Lakbay checks the receipt and records what actually arrived. Short of the first required amount, the booking waits for the rest. */
export function verifyReceipt(state: DbState, input: { paymentId: string; adminId: string; amountReceived: number }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (p.status !== "submitted") throw new RuleError("This receipt was already reviewed.");
  // A receipt still waiting when the booking was cancelled is real money: verify it, then refund it.
  // Not after a late-payment decision closed it: that decision settled the money, and a full refund would override it.
  const lateReceipt = b.status === "cancelled" && !!b.cancelKind && b.cancelKind !== "overdue" && b.cancelKind !== "late_review";
  if (b.status !== "awaiting_payment" && b.status !== "confirmed" && !lateReceipt)
    throw new RuleError("This booking is no longer active, so the receipt cannot be verified.");
  const got = input.amountReceived;
  if (!Number.isInteger(got) || got < 1 || got > p.amount)
    throw new RuleError(`Enter what arrived, from 1 to ${p.amount.toLocaleString("en-PH")} pesos. If nothing arrived, reject the receipt.`);
  settle(s, b, pkg, p, got, now, { actor: "admin", lateReceipt });
  return s;
}

/** Applies money that arrived (a verified receipt or a paid QR) to its booking. Changes `s`. */
function settle(s: DbState, b: Booking, pkg: Package, p: Payment, got: number, now: Date, how: { actor: "admin" | "system"; note?: string; lateReceipt?: boolean }) {
  const lateReceipt = how.lateReceipt ?? false;
  const asked = p.amount;
  p.amount = got;
  p.status = "verified";
  p.decidedAt = iso(now);
  const needed = b.plan === "full" ? bookingTotal(b) : bookingDown(b);
  const short = needed - verifiedPaid(s.payments, b.id);
  const wasAwaiting = b.status === "awaiting_payment";
  const confirms = wasAwaiting && short <= 0;
  // Anything verified on or after the start day while the booking still waited for payment goes to an admin: no hold, no expiry.
  const late = wasAwaiting && !lateReceipt ? lateReview(b, pkg.content, p, now) : null;
  const underReview = !!late?.late;
  if (confirms) {
    b.status = "confirmed";
    b.holdExpiresAt = null;
    b.holdReason = null;
  } else if (wasAwaiting && !underReview) {
    b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
    b.holdReason = "receipt_upload";
  }
  log(b, "receipt_verified", how.actor, now, got < asked ? `Received ${got} of ${asked}.` : how.note);
  refreshPayment(s, b);
  if (lateReceipt) {
    approveFullRefund(s, b, { reason: "Receipt verified after the booking was cancelled", decisionNote: b.reason ?? "Booking cancelled" }, now);
    notify(s, b.travelerId, "Payment verified", `${pkg.content.name}: your payment arrived after the booking was cancelled. It will be refunded in full.`, `/bookings/${b.id}`, now);
    return;
  }
  // The trip left before they were confirmed: nothing moves by itself. An admin decides whether any of it goes back.
  if (underReview) {
    p.lateReview = { cause: late!.cause };
    b.holdExpiresAt = null;
    b.holdReason = null;
    for (const u of s.users.filter((x) => x.role === "admin"))
      notify(s, u.id, "Late payment to decide", `${pkg.content.name}: A payment was verified after departure and needs a decision.`, "/admin/refunds", now);
  }
  // A down payment checked late, or a balance only partly paid, must not cost the traveler.
  let dueNote = "";
  if (!underReview && (confirms || (b.status === "confirmed" && got < asked)) && b.plan === "down_plus_balance" && verifiedPaid(s.payments, b.id) < bookingTotal(b)) {
    const moved = giveTimeToPay(b, now);
    if (moved) dueNote = ` Pay your balance by ${formatDate(moved, { month: "short", day: "numeric" })}.`;
  }
  const rest = wasAwaiting ? short : asked - got;
  notify(
    s,
    b.travelerId,
    underReview ? "Payment under review" : confirms ? "Booking confirmed" : got < asked ? "Part payment received" : "Payment verified",
    underReview
      ? `${pkg.content.name}: your payment was verified after the trip had started, so it is under review by Lakbay. Your booking is not cancelled or refunded meanwhile. We will tell you what is decided.`
      : got < asked
      ? `${pkg.content.name}: ₱${got.toLocaleString("en-PH")} arrived. Send ₱${rest.toLocaleString("en-PH")} more${wasAwaiting ? " within 24 hours" : ""}.${dueNote}`
      : `${pkg.content.name}: your payment was verified.${dueNote}`,
    `/bookings/${b.id}`,
    now,
  );
  if (confirms) notify(s, pkg.organizerId, "Joiner confirmed", `${pkg.content.name}: ${b.travelerNames[0]}'s payment was verified.`, "/organizer/departures", now);
}

/**
 * Lakbay decides a payment that was verified after departure. "Refund per policy" opens an admin refund for what the
 * booking's own terms give (paid minus the processing fee) that Lakbay then records like any other; "No refund" only
 * records the decision. "Refund in full" is for a traveler who could not join because Lakbay checked late: everything
 * paid goes back with no fee, whatever the policy says. The note is required and the traveler is told it. One decision per payment.
 */
export function decideLatePayment(
  state: DbState,
  input: { paymentId: string; adminId: string; decision: "refund_per_policy" | "refund_full" | "no_refund"; note: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const r = p.lateReview;
  if (!r) throw new RuleError("This payment is not waiting for a late-payment decision.");
  if (r.reviewedAt) throw new RuleError("This payment was already decided.");
  const note = input.note.trim();
  if (!note) throw new RuleError("Write a short note on why. The traveler will read it.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  const group = must(lateGroup(s.payments, p.id), "This payment is not waiting for a late-payment decision.");
  // A receipt not yet checked could be more money verified after departure: decide with all of it, never before.
  if (s.payments.some((x) => x.bookingId === b.id && x.status === "submitted"))
    throw new RuleError("A receipt on this booking is still waiting to be checked. Verify or reject it first, then decide.");
  const view = lateGroupReview(b, pkg.content, group.all);
  const name = pkg.content.name;
  // A booking still short when the trip started cannot be completed: it closes on this decision.
  const closes = b.status === "awaiting_payment";
  // Like an expiry, Lakbay credit goes back to the credit (not as cash) before any refund is counted.
  const fundBack = closes
    ? s.payments.filter((x) => x.bookingId === b.id && x.method === "fund" && x.status === "verified").reduce((n, x) => n + x.amount, 0)
    : 0;
  if (closes) returnCredit(s, b, now);
  let refundId: string | undefined;
  if (input.decision === "refund_per_policy") {
    if (s.refunds.some((x) => x.bookingId === b.id && isOpenRefund(x))) throw new RuleError("A refund is already open on this booking. Finish or reject it first.");
    if (view.policy.kind !== "eligible") throw new RuleError(`${view.policyText} Choose No refund, or refund outside the policy by handling it with the organizer.`);
    const amount = Math.min(view.policy.amount, unrefunded(s, b.id));
    if (amount <= 0) throw new RuleError("Nothing is left to refund on this booking.");
    refundId = nextId(s, "rf");
    s.refunds.push({ id: refundId, bookingId: b.id, amount, reason: "Payment verified after departure", origin: "admin", status: "approved", ...(b.status === "awaiting_payment" ? {} : { keepsBooking: true }), requestedAt: iso(now), decidedAt: iso(now), decisionNote: note });
    log(b, "refund_approved", "admin", now, `Late payment: refund per policy. ${note}`);
    if (refundSender(b) === "organizer")
      notify(s, pkg.organizerId, "Send an approved refund", `${name}: you were already paid out, so you send this one.`, "/organizer/refunds", now);
  }
  if (input.decision === "refund_full") {
    if (!view.items.some((i) => i.cause === "lakbay_late")) throw new RuleError("A full refund is for a payment Lakbay checked late. This one was sent after the trip started.");
    if (s.refunds.some((x) => x.bookingId === b.id && isOpenRefund(x))) throw new RuleError("A refund is already open on this booking. Finish or reject it first.");
    // Everything goes back; the traveler may take it as cash or as Lakbay credit (takeAsCredit).
    const amount = unrefunded(s, b.id);
    if (amount <= 0) throw new RuleError("Nothing is left to refund on this booking.");
    refundId = nextId(s, "rf");
    s.refunds.push({ id: refundId, bookingId: b.id, amount, reason: "Lakbay checked the payment late", origin: "admin", status: "approved", mandatory: true, requestedAt: iso(now), decidedAt: iso(now), decisionNote: note });
    log(b, "refund_approved", "admin", now, `Late payment: full refund. ${note}`);
    if (refundSender(b) === "organizer")
      notify(s, pkg.organizerId, "Send an approved refund", `${name}: you were already paid out, so you send this one.`, "/organizer/refunds", now);
  }
  for (const q of group.all) {
    q.lateReview = { ...q.lateReview!, decision: input.decision, note, reviewedAt: iso(now), reviewedBy: input.adminId, ...(refundId ? { refundId } : {}) };
  }
  const given = refundId ? s.refunds.find((x) => x.id === refundId)!.amount : 0;
  const outcome = { no_refund: "no refund", refund_per_policy: "refund per policy", refund_full: "full refund" }[input.decision];
  log(b, "payment_reviewed", "admin", now, `${outcome[0].toUpperCase()}${outcome.slice(1)}. ${note}`);
  audit(s, input.adminId, `Decided a late payment: ${outcome}`, name, now, p.id);
  if (closes) {
    // Closed by this decision, not cancelled for a reason that refunds everything (see verifyReceipt).
    b.status = "cancelled";
    delete b.swap; // the new joiner's ID is only kept while a change can still be decided
    b.cancelKind = "late_review";
    b.holdExpiresAt = null;
    b.holdReason = null;
    b.reason = "The trip started before the booking was fully paid.";
    log(b, "cancelled", "system", now, b.reason);
  }
  // One notice: the decision, and the closing when it closes the booking.
  const decided = input.decision === "no_refund" ? "Lakbay decided no refund" : `Lakbay will refund ₱${given.toLocaleString("en-PH")}`;
  const fundText = fundBack > 0 ? ` ₱${fundBack.toLocaleString("en-PH")} went back to your Lakbay credit.` : "";
  notify(
    s,
    b.travelerId,
    closes ? "Booking closed" : "Late payment decided",
    closes
      ? `${name}: your booking was closed because the trip had started before it was fully paid. ${decided}.${fundText} ${note}`
      : input.decision === "no_refund" ? `${name}: Lakbay decided no refund for your payment. ${note}` : `${name}: Lakbay will refund ₱${given.toLocaleString("en-PH")} of what you paid. ${note}`,
    `/bookings/${b.id}`,
    now,
  );
  refreshPayment(s, b);
  return s;
}

/**
 * A receipt Lakbay rejected (wrong or unreadable picture) whose booking then closed, but the money did arrive:
 * the admin confirms it, sends it back outside the app and records the reference. All of it goes back, with no fee.
 */
export function refundRejectedPayment(state: DbState, input: { paymentId: string; adminId: string; reference: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (p.status !== "rejected" || p.method !== "gcash") throw new RuleError("Only a rejected receipt can be refunded this way.");
  if (b.status !== "expired" && b.status !== "cancelled" && b.status !== "declined")
    throw new RuleError("This booking is still open. Refund this receipt once the booking closes.");
  if (transferCounted(s.payments, p)) throw new RuleError("A transfer with this reference number is already counted, so it is not owed again.");
  const reference = input.reference.trim();
  if (!reference) throw new RuleError("Enter the reference number of the money you sent.");
  p.status = "verified";
  p.decidedAt = iso(now);
  delete p.rejectReason;
  s.refunds.push({ id: nextId(s, "rf"), bookingId: b.id, amount: p.amount, reason: "Money received on a rejected receipt", origin: "admin", status: "recorded", mandatory: true, keepsBooking: true, requestedAt: iso(now), decidedAt: iso(now), recordedAt: iso(now), reference });
  log(b, "refund_recorded", "admin", now, reference);
  audit(s, input.adminId, "Refunded money received on a rejected receipt", pkg.content.name, now, p.id);
  notify(s, b.travelerId, "Refund sent", `${pkg.content.name}: Lakbay found your ₱${p.amount.toLocaleString("en-PH")} and sent it back. Reference ${reference}.`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** Moves a balance due date that is about to pass to 3 days from now. Returns the new date if it moved. */
function giveTimeToPay(b: Booking, now: Date): string | null {
  const soon = daysBefore(manilaDate(now), -3);
  if (b.balanceDueDate >= soon) return null;
  b.balanceDueDate = soon;
  delete b.overdueNotifiedAt;
  return soon;
}

export function rejectReceipt(state: DbState, input: { paymentId: string; adminId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const p = must(s.payments.find((x) => x.id === input.paymentId), "Payment not found.");
  const b = bookingOf(s, p.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (p.status !== "submitted") throw new RuleError("This receipt was already reviewed.");
  if (!input.reason.trim()) throw new RuleError("Tell the joiner what is wrong with the receipt.");
  p.status = "rejected";
  p.rejectReason = input.reason.trim();
  p.decidedAt = iso(now);
  // A rejected receipt restarts the 24-hour clock.
  if (b.status === "awaiting_payment") {
    b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
    b.holdReason = "receipt_upload";
  } else if (b.status === "confirmed") giveTimeToPay(b, now);
  log(b, "receipt_rejected", "admin", now, p.rejectReason);
  // A closed booking takes no new receipt: point to the booking, not the pay page.
  const open = b.status === "awaiting_payment" || b.status === "confirmed";
  notify(s, b.travelerId, "Receipt rejected", `${pkg.content.name}: ${p.rejectReason}${open ? "" : " Your booking is closed, so there is nothing more to upload."}`, open ? `/bookings/${b.id}/pay` : `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** Records that Lakbay released a booking's held money to the organizer, less its cut. No money moves here. */
export function releasePayout(state: DbState, input: { adminId: string; bookingId: string }, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, "Released a payout", `Booking ${input.bookingId}`, now);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  const refusal = releaseRefusal(s, b.id, now);
  if (refusal) throw new RuleError(refusal);
  const held = heldAmount(b.id, s.payments, s.refunds, s.credits);
  const cut = Math.round(held * LAKBAY_CUT);
  b.release = { at: iso(now), amount: held - cut, cut };
  notify(s, pkg.organizerId, "Money released to you", `${pkg.content.name}: ₱${(held - cut).toLocaleString("en-PH")} for ${b.travelerNames[0]}'s booking.`, "/organizer", now);
  return s;
}

// ── traveler: cancel ───────────────────────────────────────────────────────

export function cancelBooking(state: DbState, input: { bookingId: string; travelerId: string; reason?: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (b.status !== "awaiting_payment")
    throw new RuleError(
      b.status === "confirmed"
        ? "This booking has money paid. Cancel it for Lakbay credit instead."
        : "This booking can no longer be cancelled.",
    );
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  if (payments.some((p) => p.status === "submitted"))
    throw new RuleError("Your receipt is being checked. Message the organizer or wait for the result.");
  // Lakbay credit spent on it simply goes back; money sent another way is refunded in full when the hold ends.
  if (verifiedPaid(payments.filter((p) => p.method !== "fund"), b.id) > 0)
    throw new RuleError("Part of the payment has arrived. Send the rest, or let the hold end and it is refunded in full.");
  returnCredit(s, b, now);
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason?.trim() || undefined;
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  refreshPayment(s, b);
  return s;
}

// ── traveler: cancel a paid booking for Lakbay credit ──────────────────────

/** Why this paid booking can't be cancelled for credit now (null = it can). The screen and the action share it. */
export function creditCancelRefusal(state: DbState, input: { bookingId: string; travelerId: string }, now = nowOf(state)): string | null {
  const b = state.bookings.find((x) => x.id === input.bookingId);
  const pkg = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (b.travelerId !== input.travelerId) return "This is not your booking.";
  if (b.status !== "confirmed") return "Only a confirmed booking can be cancelled for Lakbay credit.";
  if (b.dateChange?.status === "open") return "The trip dates changed. Answer the date change on your booking page first.";
  if (verifiedPaid(state.payments, b.id) <= 0) return "Nothing has been paid on this booking.";
  if (state.payments.some((p) => p.bookingId === b.id && p.status === "submitted"))
    return "Your latest receipt is still being checked. Wait for the result, then cancel.";
  if (qrPending(b, now)) return "A QR payment is still open on this booking. Pay it, or wait for it to expire, then cancel.";
  if (state.payments.some((p) => p.bookingId === b.id && p.lateReview && !p.lateReview.reviewedAt))
    return "Lakbay is deciding on a payment verified after departure. You can cancel once it is decided.";
  if (state.refunds.some((r) => r.bookingId === b.id && isOpenRefund(r))) return "A refund is open on this booking.";
  if (b.release) return "The money for this booking was already released to the organizer.";
  const eligible = bookingRefundEligibility(b, pkg.content, now);
  if (eligible.kind === "non_refundable") return "This package is non-refundable, so cancelling gives nothing back.";
  if (eligible.kind === "closed") return "The refund window for this package has closed.";
  if (creditPreview(b, pkg.content, state.payments, state.refunds, state.credits).credit <= 0)
    return "The processing fee would take all of what you paid, so there is no credit to get.";
  return null;
}

/**
 * Spec 6: a traveler cancelling a paid booking inside the refund window gets Lakbay credit at once: everything paid
 * minus the processing fee. No approval, no cash. The seats reopen. The fee stays held for the organizer.
 */
export function cancelForCredit(state: DbState, input: { bookingId: string; travelerId: string; reason?: string }, now = nowOf(state)): DbState {
  const refusal = creditCancelRefusal(state, input, now);
  if (refusal) throw new RuleError(refusal);
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  const { credit } = creditPreview(b, pkg.content, s.payments, s.refunds, s.credits);
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason?.trim() || undefined;
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  issueCredit(s, b, credit, now);
  notify(
    s,
    b.travelerId,
    "Booking cancelled",
    `${pkg.content.name}: ₱${credit.toLocaleString("en-PH")} of Lakbay credit is ready to use on any trip until ${formatDate(addDays(manilaDate(now), CREDIT_DAYS), { month: "short", day: "numeric", year: "numeric" })}.`,
    "/wallet",
    now,
  );
  notify(s, pkg.organizerId, "A joiner cancelled", `${b.travelerNames[0]} cancelled ${pkg.content.name}. The ${b.seats === 1 ? "seat is" : "seats are"} open again and the processing fee stays with you.`, `/organizer/departures/${pkg.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** Why this paid booking can't be cancelled for a cash refund now (null = it can). Credit already spent on it goes back as credit, not cash. */
export function cashCancelRefusal(state: DbState, input: { bookingId: string; travelerId: string }, now = nowOf(state)): string | null {
  const refusal = creditCancelRefusal(state, input, now);
  if (refusal) return refusal;
  if (state.payments.some((p) => p.bookingId === input.bookingId && p.method === "fund" && p.status === "verified"))
    return "Part of this booking was paid with Lakbay credit, so cancelling gives Lakbay credit back, not cash.";
  return null;
}

/**
 * The same cancel as `cancelForCredit`, but the money comes back as cash: everything paid minus the processing fee,
 * sent to the traveler's GCash by Lakbay while it still holds the money. The rules promise it, so there is nothing
 * to approve: it goes straight to Lakbay's list to send. The seats reopen and the fee stays held for the organizer.
 */
export function cancelForRefund(state: DbState, input: { bookingId: string; travelerId: string; reason?: string; gcash?: string }, now = nowOf(state)): DbState {
  const refusal = cashCancelRefusal(state, input, now);
  if (refusal) throw new RuleError(refusal);
  // A number given here is checked before anything changes, then saved in the same step.
  const number = input.gcash === undefined ? undefined : gcashNumber(input.gcash);
  if (input.gcash !== undefined && !number) throw new RuleError(PHONE_ERROR);
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  if (number) b.refundGcash = number;
  const pkg = packageOf(s, b.packageId);
  const { credit: amount, percent } = creditPreview(b, pkg.content, s.payments, s.refunds, s.credits);
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = input.reason?.trim() || undefined;
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  s.refunds.push({
    id: nextId(s, "rf"),
    bookingId: b.id,
    amount,
    reason: "Cancelled by the traveler",
    origin: "traveler",
    status: "approved",
    mandatory: true,
    decisionNote: `Refund of what you paid less the ${percent}% processing fee.`,
    requestedAt: iso(now),
    decidedAt: iso(now),
  });
  log(b, "refund_approved", "system", now, `Refund after the ${percent}% processing fee. Owed back.`);
  notify(s, b.travelerId, "Booking cancelled", `${pkg.content.name}: ₱${amount.toLocaleString("en-PH")} will be sent back to your GCash. Lakbay sends it, then you get a notice.`, `/bookings/${b.id}`, now);
  notify(s, pkg.organizerId, "A joiner cancelled", `${b.travelerNames[0]} cancelled ${pkg.content.name}. The ${b.seats === 1 ? "seat is" : "seats are"} open again and the processing fee stays with you.`, `/organizer/departures/${pkg.id}`, now);
  notifyRefundSender(s, b, now);
  refreshPayment(s, b);
  return s;
}

/** Adds Lakbay credit made from this booking's money: usable on any trip for 365 days. */
function issueCredit(s: DbState, b: Booking, amount: number, now: Date): Credit {
  const credit: Credit = {
    id: nextId(s, "cr"),
    travelerId: b.travelerId,
    total: amount,
    amount,
    issuedAt: iso(now),
    expiresOn: addDays(manilaDate(now), CREDIT_DAYS),
    sourceBookingId: b.id,
  };
  (s.credits ??= []).push(credit);
  return credit;
}

// ── traveler: rebook a paid booking onto another departure ────────────────

const sameTrip = (a: PackageContent, b: PackageContent) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();

/**
 * The first move of a booking is free. A booking that is itself the result of a move carries the processing fee
 * on the next one, so nobody can hop between departures without limit. Returns what goes with the traveler.
 */
export function rebookCarry(state: DbState, bookingId: string): { held: number; percent: number; carry: number } {
  const b = state.bookings.find((x) => x.id === bookingId);
  const pkg = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return { held: 0, percent: 0, carry: 0 };
  const held = heldAmount(b.id, state.payments, state.refunds, state.credits);
  const percent = b.rebookedFrom ? feePercent(b, pkg.content) : 0;
  return { held, percent, carry: refundAfterFee(held, percent) };
}

/** Departures a paid booking can move to: the same organizer's same trip, open, still ahead, with room, and not one the traveler is already on. */
export function rebookTargets(state: DbState, bookingId: string, now = nowOf(state)): Package[] {
  const b = state.bookings.find((x) => x.id === bookingId);
  const from = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !from) return [];
  return state.packages
    .filter(
      (p) =>
        p.id !== from.id &&
        p.status === "published" &&
        p.organizerId === from.organizerId &&
        sameTrip(p.content, from.content) &&
        now.getTime() < startOfDay(p.content.startDate).getTime() &&
        slotsLeft(p, state.bookings, state.payments) >= b.seats &&
        !liveBookingOnTrip(state.bookings, b.travelerId, p.id),
    )
    .sort((x, y) => x.content.startDate.localeCompare(y.content.startDate));
}

/** A down payment plan carries over only while the new departure still has a down payment and its balance date is ahead. */
function rebookPlan(old: Booking, c: PackageContent, now: Date): PaymentPlan {
  return old.plan === "down_plus_balance" && now.getTime() <= endOfDay(balanceDueFor(c)).getTime() && c.downPaymentPerSeat < c.pricePerSeat ? "down_plus_balance" : "full";
}

/** What moving to a departure would come to: its total, what must be paid to confirm, and what is left over as credit. */
export function rebookQuote(state: DbState, bookingId: string, toPackageId: string, now = nowOf(state)) {
  const old = state.bookings.find((x) => x.id === bookingId);
  const target = state.packages.find((p) => p.id === toPackageId);
  if (!old || !target) return null;
  const c = target.content;
  const agePriced = c.childPricePerSeat !== undefined || c.infantPricePerSeat !== undefined;
  const priced = {
    pricePerSeat: c.pricePerSeat,
    downPaymentPerSeat: c.downPaymentPerSeat,
    seats: old.seats,
    ...(agePriced && old.travelerBirthdates ? { seatPrices: old.travelerBirthdates.map((d) => seatPrice(c, d)) } : {}),
  };
  const plan = rebookPlan(old, c, now);
  const total = bookingTotal(priced);
  const needed = plan === "full" ? total : bookingDown(priced);
  const { carry } = rebookCarry(state, bookingId);
  return { plan, total, needed, carry, toPay: Math.max(0, needed - carry), creditLeft: Math.max(0, carry - total) };
}

/** Why this paid booking can't be moved now (null = it can). The screen and the action share it. */
export function rebookRefusal(state: DbState, input: { bookingId: string; travelerId: string }, now = nowOf(state)): string | null {
  const b = state.bookings.find((x) => x.id === input.bookingId);
  const pkg = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (b.travelerId !== input.travelerId) return "This is not your booking.";
  if (b.status !== "confirmed") return "Only a confirmed booking can be moved to another date.";
  if (isSuspended(state, pkg.organizerId)) return SUSPENDED;
  if (b.dateChange?.status === "open") return "The trip dates changed. Answer the date change on your booking page first.";
  if (verifiedPaid(state.payments, b.id) <= 0) return "Nothing has been paid on this booking.";
  if (state.payments.some((p) => p.bookingId === b.id && p.status === "submitted"))
    return "Your latest receipt is still being checked. Wait for the result, then rebook.";
  if (qrPending(b, now)) return "A payment is still open on this booking. Pay it, or wait for it to expire, then rebook.";
  if (state.payments.some((p) => p.bookingId === b.id && p.lateReview && !p.lateReview.reviewedAt))
    return "Lakbay is deciding on a payment verified after departure. You can rebook once it is decided.";
  if (state.refunds.some((r) => r.bookingId === b.id && isOpenRefund(r))) return "A refund is open on this booking.";
  if (b.release) return "The money for this booking was already released to the organizer.";
  const window = rebookWindow(b, pkg.content, now);
  if (window.kind !== "eligible")
    return `Moving to another date closed${window.kind === "closed" ? ` on ${formatDate(window.deadline)}` : ""}, the same day refunds close. The suppliers are already paid after that.`;
  if (rebookCarry(state, b.id).carry <= 0) return "The processing fee would take all of what you paid, so there is nothing to move.";
  if (!rebookTargets(state, b.id, now).length) return "There is no other open departure of this trip with room for everyone on this booking.";
  return null;
}

/**
 * The traveler moves a paid booking to another departure of the same trip. What was paid goes with them as Lakbay credit
 * that pays the new booking at once (no fee the first time). A dearer trip leaves a difference to pay; a cheaper one leaves
 * the difference as credit. The old seats open for others. Returns the new booking.
 */
export function rebookBooking(
  state: DbState,
  input: { bookingId: string; travelerId: string; toPackageId: string },
  now = nowOf(state),
): { state: DbState; bookingId: string } {
  const refusal = rebookRefusal(state, input, now);
  if (refusal) throw new RuleError(refusal);
  const old = state.bookings.find((x) => x.id === input.bookingId)!;
  const from = state.packages.find((p) => p.id === old.packageId)!;
  const target = rebookTargets(state, old.id, now).find((p) => p.id === input.toPackageId);
  if (!target) throw new RuleError("That departure is not open for moving this booking to.");
  if (!old.travelerBirthdates) throw new RuleError("This booking has no birth dates on it, so it can't be moved. Message the organizer.");
  const c = target.content;

  // Book the new departure first, so a refusal there leaves everything as it was.
  const made = requestBooking(
    state,
    {
      packageId: target.id,
      travelerId: old.travelerId,
      travelerNames: old.travelerNames,
      travelerBirthdates: old.travelerBirthdates,
      ...(old.emergencyContact ? { emergencyContact: old.emergencyContact } : {}),
      ...(old.refundGcash ? { refundGcash: old.refundGcash } : {}),
      plan: rebookPlan(old, c, now),
      acknowledgedCloseTrips: true,
      useCredit: false,
    },
    now,
  );
  const s = made.state;
  const b = bookingOf(s, old.id);
  const next = bookingOf(s, made.bookingId);
  const { carry } = rebookCarry(s, b.id);
  const where = `${c.name}, ${formatDateRange(c.startDate, c.endDate)}`;

  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = `Moved to ${where}.`;
  b.cancelKind = "rebook";
  b.rebookedTo = next.id;
  log(b, "cancelled", "traveler", now, b.reason);
  next.rebookedFrom = b.id;
  next.timeline[0] = { ...next.timeline[0], note: `Moved from ${formatDateRange(from.content.startDate, from.content.endDate)}.` };

  const credit = issueCredit(s, b, carry, now);
  const rest = applyCredit(s, next, [credit], now);
  const name = c.name;
  if (rest === 0) {
    notify(s, b.travelerId, "Booking moved", `${name}: your booking moved to ${formatDateRange(c.startDate, c.endDate)}. What you paid went with it.`, `/bookings/${next.id}`, now);
  } else
    notify(s, b.travelerId, "Booking moved", `${name}: your booking moved to ${formatDateRange(c.startDate, c.endDate)}. Pay the remaining ₱${rest.toLocaleString("en-PH")} within 24 hours, by ${formatDate(next.holdExpiresAt!, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}, to keep it.`, `/bookings/${next.id}/pay`, now);
  notify(s, from.organizerId, "A joiner moved dates", `${b.travelerNames[0]} moved from ${formatDateRange(from.content.startDate, from.content.endDate)} to ${formatDateRange(c.startDate, c.endDate)}. The ${b.seats === 1 ? "seat is" : "seats are"} open again.`, `/organizer/departures/${from.id}`, now);
  refreshPayment(s, b);
  refreshPayment(s, next);
  return { state: s, bookingId: next.id };
}

/**
 * A move whose difference was never paid ends and the credit comes back. The traveler had a seat before the move,
 * so if that date still has room they are booked on it again, paid with the same credit. Throws when they cannot be.
 */
function putBackOnOldDate(state: DbState, expiredId: string, fundIds: string[], now: Date): DbState {
  const exp = state.bookings.find((x) => x.id === expiredId);
  const old = exp?.rebookedFrom ? state.bookings.find((x) => x.id === exp.rebookedFrom) : undefined;
  if (!exp || !old || old.cancelKind !== "rebook" || !old.travelerBirthdates) throw new RuleError("Nothing to put back.");
  const pkg = packageOf(state, old.packageId);
  const made = requestBooking(
    state,
    {
      packageId: pkg.id,
      travelerId: old.travelerId,
      travelerNames: old.travelerNames,
      travelerBirthdates: old.travelerBirthdates,
      ...(old.emergencyContact ? { emergencyContact: old.emergencyContact } : {}),
      ...(old.refundGcash ? { refundGcash: old.refundGcash } : {}),
      plan: rebookPlan(old, pkg.content, now),
      acknowledgedCloseTrips: true,
      useCredit: false,
    },
    now,
  );
  const s = made.state;
  const back = bookingOf(s, made.bookingId);
  back.timeline[0] = { ...back.timeline[0], note: "Put back on your first date: the difference for the move was not paid." };
  const credits = (s.credits ?? []).filter((f) => fundIds.includes(f.id));
  const rest = applyCredit(s, back, credits, now);
  bookingOf(s, old.id).rebookedTo = back.id;
  const when = formatDateRange(pkg.content.startDate, pkg.content.endDate);
  notify(
    s,
    back.travelerId,
    "Back on your first date",
    `${pkg.content.name}: the difference for the move was not paid, so you are back on ${when}.${rest > 0 ? ` Pay the remaining ₱${rest.toLocaleString("en-PH")} within 24 hours to keep it.` : ""}`,
    rest > 0 ? `/bookings/${back.id}/pay` : `/bookings/${back.id}`,
    now,
  );
  refreshPayment(s, back);
  return s;
}

/**
 * Spec 9: money owed back (organizer or Lakbay cancelled, new dates declined, …) can be taken as Lakbay credit
 * instead of cash, with no fee, while Lakbay still holds it. The refund closes as `credited`.
 */
export function takeAsCredit(state: DbState, input: { refundId: string; travelerId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { r, b, pkg } = refundOf(s, input.refundId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (!isOpenRefund(r)) throw new RuleError(r.status === "recorded" ? "This refund was already sent." : "This refund is no longer open.");
  if (refundSender(b) !== "admin") throw new RuleError("The money was released to the organizer, so this refund comes back as cash.");
  const amount = r.amount + (r.fundCredit ?? 0);
  if (amount <= 0 || amount > unrefunded(s, b.id)) throw new RuleError("Nothing is left to refund on this booking.");
  r.status = "credited";
  r.decidedAt = iso(now);
  issueCredit(s, b, amount, now);
  log(b, "refund_recorded", "traveler", now, "Taken as Lakbay credit.");
  endWithRefund(s, b, r, "traveler", now);
  notify(s, b.travelerId, "Lakbay credit added", `${pkg.content.name}: ₱${amount.toLocaleString("en-PH")} of Lakbay credit is ready to use on any trip.`, "/wallet", now);
  refreshPayment(s, b);
  return s;
}

/** The GCash number a cash refund goes to, asked when cash is owed back. */
export function setRefundGcash(state: DbState, input: { bookingId: string; travelerId: string; gcash: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  const number = gcashNumber(input.gcash);
  if (!number) throw new RuleError("Enter your GCash number for the refund, like +63 917 123 4567.");
  if (!s.refunds.some((r) => r.bookingId === b.id && isOpenRefund(r))) throw new RuleError("No refund is waiting on this booking.");
  b.refundGcash = number;
  const pkg = packageOf(s, b.packageId);
  if (refundSender(b) === "organizer") notify(s, pkg.organizerId, "Refund number added", `${pkg.content.name}: ${b.travelerNames[0]} added a GCash number for their refund.`, "/organizer/refunds", now);
  else for (const u of s.users.filter((x) => x.role === "admin")) notify(s, u.id, "Refund number added", `${pkg.content.name}: a refund can be sent now.`, "/admin/refunds", now);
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
  if (state.refunds.some((r) => r.bookingId === b.id && (isOpenRefund(r)))) return "A refund is open on this booking.";
  // With nothing left after the fee there is no credit to cancel for, so giving up the seat is the way out.
  if (bookingRefundEligibility(b, pkg.content, now).kind === "eligible" && creditPreview(b, pkg.content, state.payments, state.refunds, state.credits).credit > 0)
    return "You can still cancel this booking for Lakbay credit. Do that instead.";
  return null;
}

export function releaseSeat(state: DbState, input: { bookingId: string; travelerId: string; reason?: string }, now = nowOf(state)): DbState {
  const refusal = seatReleaseRefusal(state, input, now);
  if (refusal) throw new RuleError(refusal);
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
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

/** Key order is ignored: synced rows can come back with their keys moved around. */
const stable = (v: unknown) =>
  JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

/** A draft nobody has touched since it was made. Drafts can't be deleted, so it is opened again instead of adding a twin. */
function untouchedDraft(s: DbState, organizerId: string, content: PackageContent): Package | undefined {
  return s.packages.find((p) => p.organizerId === organizerId && p.status === "draft" && stable(p.content) === stable(content));
}

export function createPackageDraft(state: DbState, input: { organizerId: string }, now = nowOf(state)): { state: DbState; packageId: string } {
  const s = clone(state);
  if (!s.organizers.some((o) => o.userId === input.organizerId)) throw new RuleError("Only organizers can create packages.");
  const blank = untouchedDraft(s, input.organizerId, emptyContent());
  if (blank) return { state: s, packageId: blank.id };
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
  const checkSchedule = pkg.status !== "published" || c.startDate !== pkg.content.startDate || c.balanceDueDate !== pkg.content.balanceDueDate;
  if (pkg.status !== "published" && c.balanceDueDate && c.balanceDueDate < manilaDate(now))
    throw new RuleError("The balance due date cannot be in the past.");
  if (pkg.status === "pending_review") {
    const incomplete = missingForPublish(c, now);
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
  if (datesChanged(pkg.content, c) && c.startDate && startOfDay(c.startDate).getTime() <= now.getTime())
    throw new RuleError("The new start date must be in the future.");
  if (c.totalSlots < slotsTaken(s.bookings, s.payments, pkg.id))
    throw new RuleError(`${slotsTaken(s.bookings, s.payments, pkg.id)} slots are already booked. Total slots cannot go below that.`);
  const missing = missingForPublish(c, checkSchedule ? now : undefined);
  if (missing.length) throw new RuleError(`Missing or invalid: ${missing.join(", ")}.`);
  if (needsApproval(pkg.content, c)) pkg.pendingEdit = c; // public version stays until admin approves
  else {
    const before = pkg.content;
    pkg.content = c; // other edits go live at once
    noticeMeetingChange(s, pkg, before, now);
  }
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

/** Takes back what is waiting for the admin: a listing returns to draft, an edit is dropped. */
export function withdrawSubmission(state: DbState, input: { packageId: string; organizerId: string }): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if (pkg.status === "pending_review") pkg.status = "draft";
  else if (pkg.status === "published" && pkg.pendingEdit) pkg.pendingEdit = null;
  else throw new RuleError("Nothing is waiting for the admin.");
  return s;
}

export function deleteDraft(state: DbState, input: { packageId: string; organizerId: string }): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if ((pkg.status !== "draft" && pkg.status !== "rejected") || s.bookings.some((b) => b.packageId === pkg.id))
    throw new RuleError("Only a draft nobody booked can be deleted.");
  s.packages = s.packages.filter((p) => p.id !== pkg.id);
  return s;
}

export function duplicatePackage(state: DbState, input: { packageId: string; organizerId: string }, now = nowOf(state)): { state: DbState; packageId: string } {
  const s = clone(state);
  const src = ownPackage(s, input.packageId, input.organizerId);
  // New departure: same content, dates must be set again. Goes through admin approval like any new package.
  const content = { ...structuredClone(src.content), name: `${src.content.name} (new departure)`, startDate: "", endDate: "", balanceDueDate: "" };
  const unused = untouchedDraft(s, src.organizerId, content);
  if (unused) return { state: s, packageId: unused.id };
  const copy: Package = {
    id: nextId(s, "pk"),
    organizerId: src.organizerId,
    status: "draft",
    content,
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
    .reduce((n, r) => n + r.amount + (r.fundCredit ?? 0), 0);
  const fund = (s.credits ?? []).filter((f) => f.sourceBookingId === bookingId).reduce((n, f) => n + f.total, 0);
  return Math.max(0, paid - recorded - fund);
}

/**
 * The booking ended for a reason the traveler did not choose: everything verified as paid goes back.
 * The organizer's step counts as done, so only Lakbay approves. Reuses the open refund so there is
 * never a second one, and leaves out what was already recorded. Returns what is owed.
 */
function approveFullRefund(s: DbState, b: Booking, input: { reason: string; decisionNote: string }, now: Date): number {
  const owed = unrefunded(s, b.id);
  const open = s.refunds.find((r) => r.bookingId === b.id && isOpenRefund(r));
  if (open && owed <= 0) {
    // Nothing left to send back: an open refund would only pay out twice.
    open.status = "rejected";
    open.decisionNote = "Everything paid was already refunded.";
    open.decidedAt = iso(now);
    log(b, "refund_rejected", "system", now, open.decisionNote);
    return 0;
  }
  if (owed <= 0) return 0;
  if (open) open.mandatory = true;
  // Already waiting for Lakbay, or approved, at the full amount: nothing to change.
  if (open && open.amount === owed && open.status !== "requested") return owed;
  const patch = { amount: owed, status: "approved" as const, decisionNote: input.decisionNote, decidedAt: iso(now) };
  if (open) {
    Object.assign(open, patch);
    delete open.fundCredit; // the full refund replaces the traveler's split
    delete open.keepsBooking; // everything goes back now, so the booking can show as refunded
  }
  else s.refunds.push({ id: nextId(s, "rf"), bookingId: b.id, reason: input.reason, origin: "organizer", requestedAt: iso(now), mandatory: true, ...patch });
  log(b, "refund_approved", "system", now, "Full refund of verified payments. Owed back.");
  notifyRefundSender(s, b, now);
  return owed;
}

/** Whoever holds the money is told a refund is owed: Lakbay, or the organizer once it was released. */
function notifyRefundSender(s: DbState, b: Booking, now: Date) {
  const name = packageOf(s, b.packageId).content.name;
  if (refundSender(b) === "organizer") notify(s, packageOf(s, b.packageId).organizerId, "Refund to send", `${name}: you were already paid out, so you send this refund.`, "/organizer/refunds", now);
  else for (const u of s.users.filter((x) => x.role === "admin")) notify(s, u.id, "Refund to send", `${name}: a refund is owed back.`, "/admin/refunds", now);
}

const audit = (s: DbState, actorId: string, action: string, subject: string, now: Date, ref?: string) => {
  (s.audit ??= []).push({ at: iso(now), actorId, action, subject, ref });
};

const SUSPENDED = "This organizer is suspended, so their trips take no new bookings.";
const isSuspended = (s: DbState, organizerId: string) => !!s.organizers.find((o) => o.userId === organizerId)?.suspended;

function suspend(s: DbState, organizerId: string, reason: string, now: Date) {
  const o = must(s.organizers.find((x) => x.userId === organizerId), "Organizer not found.");
  if (o.suspended) throw new RuleError("This organizer is already suspended.");
  o.suspended = { at: iso(now), reason };
  for (const { b, pkg } of upcomingBookings(s, organizerId, now))
    notify(
      s,
      b.travelerId,
      "Your organizer is suspended",
      `${pkg.content.name}: your booking stays. You can wait for the suspension to be lifted, or cancel now and get back everything you paid.`,
      `/bookings/${b.id}`,
      now,
    );
  notify(s, organizerId, "Your account is suspended", `Reason: ${reason.replace(/[.\s]+$/, "")}. Your trips are hidden and take no new bookings. Confirmed bookings stay.`, "/organizer", now);
}

const TRAVELER_SUSPENDED = "Your account is suspended, so you can't make new bookings. Your current bookings stay.";

/** The administrator suspends or reactivates a traveler. A suspended traveler can't book; what they already booked stays. */
export function setTravelerSuspended(
  state: DbState,
  input: { adminId: string; travelerId: string; suspended: boolean; reason: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  const u = must(s.users.find((x) => x.id === input.travelerId && x.role === "traveler"), "Traveler not found.");
  const reason = input.reason.trim();
  if (!reason) throw new RuleError("Give a reason. The traveler receives it.");
  if (input.suspended) {
    if (u.suspended) throw new RuleError("This traveler is already suspended.");
    u.suspended = { at: iso(now), reason };
    notify(s, u.id, "Your account is suspended", `Reason: ${reason.replace(/[.\s]+$/, "")}. You can't make new bookings. Your current bookings stay.`, "/bookings", now);
  } else {
    if (!u.suspended) throw new RuleError("This traveler is not suspended.");
    delete u.suspended;
    notify(s, u.id, "Your account is active again", reason, "/trips", now);
  }
  audit(s, input.adminId, input.suspended ? "Suspended a traveler" : "Lifted a traveler suspension", u.name, now, u.id);
  return s;
}

export function setOrganizerSuspended(
  state: DbState,
  input: { adminId: string; organizerId: string; suspended: boolean; reason: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, input.suspended ? "Suspended an organizer" : "Lifted a suspension", s.organizers.find((o) => o.userId === input.organizerId)?.brand ?? input.organizerId, now, input.organizerId);
  const reason = input.reason.trim();
  if (!reason) throw new RuleError("Give a reason. The organizer receives it.");
  if (input.suspended) suspend(s, input.organizerId, reason, now);
  else {
    const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
    if (!o.suspended) throw new RuleError("This organizer is not suspended.");
    delete o.suspended;
    notify(s, o.userId, "Your account is active again", reason, "/organizer", now);
    // A balance that fell due while the organizer was suspended gets three more days, so nobody loses a down payment for waiting.
    const soon = daysBefore(manilaDate(now), -3);
    for (const { b, pkg } of upcomingBookings(s, o.userId, now)) {
      const owes = b.status === "confirmed" && verifiedPaid(s.payments, b.id) < bookingTotal(b) && b.balanceDueDate < soon;
      if (owes) {
        b.balanceDueDate = soon;
        delete b.overdueNotifiedAt;
      }
      notify(
        s,
        b.travelerId,
        "Your organizer is active again",
        `${pkg.content.name}: the trip goes on.${owes ? ` Pay your balance by ${soon}.` : ""}`,
        `/bookings/${b.id}`,
        now,
      );
    }
  }
  return s;
}

/** Live bookings on this organizer's trips that have not started: the people a suspension affects. */
function upcomingBookings(s: DbState, organizerId: string, now: Date) {
  return s.bookings.flatMap((b) => {
    if (b.status !== "awaiting_payment" && b.status !== "confirmed") return [];
    const pkg = s.packages.find((p) => p.id === b.packageId);
    if (!pkg || pkg.organizerId !== organizerId || pkg.status !== "published") return [];
    return now.getTime() < startOfDay(pkg.content.startDate).getTime() ? [{ b, pkg }] : [];
  });
}

/** The organizer is suspended and the traveler would rather not wait: out now, everything paid comes back, whatever the policy says. */
export function leaveSuspendedTrip(state: DbState, input: { bookingId: string; travelerId: string }, now = nowOf(state)): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  if (!isSuspended(s, pkg.organizerId)) throw new RuleError("The organizer is not suspended, so the usual refund terms apply.");
  if (!upcomingBookings(s, pkg.organizerId, now).some((x) => x.b.id === b.id)) throw new RuleError("This booking can no longer be cancelled this way.");
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = "The organizer was suspended.";
  b.cancelKind = "traveler";
  log(b, "cancelled", "traveler", now, b.reason);
  const owed = approveFullRefund(s, b, { reason: "The organizer was suspended", decisionNote: "Full refund: the traveler chose not to wait." }, now);
  notify(s, pkg.organizerId, "A joiner cancelled", `${pkg.content.name}: they chose not to wait out the suspension.${owed > 0 ? " Their payments go back in full." : ""}`, `/organizer/departures/${pkg.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** The admin takes a published trip down: the same effect on bookings as the organizer cancelling it. */
export function removeTrip(state: DbState, input: { adminId: string; packageId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, "Removed a trip", packageOf(s, input.packageId).content.name, now, input.packageId);
  const pkg = packageOf(s, input.packageId);
  if (pkg.status !== "published") throw new RuleError("Only a published trip can be removed.");
  if (now.getTime() > endOfDay(pkg.content.endDate).getTime()) throw new RuleError("This trip has already ended.");
  const reason = input.reason.trim();
  if (!reason) throw new RuleError("Give a reason. The organizer and the joiners receive it.");
  cancelTrip(s, pkg, reason, "admin", now);
  notify(s, pkg.organizerId, "Lakbay removed your trip", `${pkg.content.name}: ${reason}`, "/organizer/departures", now);
  return s;
}

export function cancelDeparture(state: DbState, input: { packageId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  audit(s, input.organizerId, "Cancelled a departure", pkg.content.name, now, pkg.id);
  if (pkg.status !== "published") throw new RuleError("Only a published departure can be cancelled.");
  if (now.getTime() > endOfDay(pkg.content.endDate).getTime()) throw new RuleError("This trip has already ended.");
  if (!input.reason.trim()) throw new RuleError("Give joiners a reason for the cancellation.");
  const reason = input.reason.trim();
  cancelTrip(s, pkg, reason, "organizer", now);
  return s;
}

/** The departure is off: unchecked receipts are closed, every live booking is cancelled and everything paid goes back. */
function cancelTrip(s: DbState, pkg: Package, reason: string, actor: "organizer" | "admin", now: Date) {
  pkg.status = "cancelled";
  pkg.cancelReason = reason;

  for (const b of s.bookings.filter((x) => x.packageId === pkg.id)) {
    if (b.status === "cancelled" && b.seatsKept) {
      if (approveFullRefund(s, b, { reason: "The trip was cancelled after you gave up your seat", decisionNote: reason }, now) > 0) {
        b.cancelKind = "departure";
        b.reason = reason;
        delete b.seatsKept;
        notify(s, b.travelerId, "Departure cancelled", `${pkg.content.name} was cancelled: ${reason} What you paid will be refunded in full.`, `/bookings/${b.id}`, now);
        refreshPayment(s, b);
      }
      continue;
    }
    if (b.status !== "awaiting_payment" && b.status !== "confirmed") continue;
    b.status = "cancelled";
    delete b.swap; // the new joiner's ID is only kept while a change can still be decided
    b.holdExpiresAt = null;
    b.holdReason = null;
    b.reason = reason;
    b.cancelKind = "departure";
    log(b, "cancelled", actor, now, reason);
    const owed = approveFullRefund(s, b, { reason: `Departure cancelled by ${actor === "admin" ? "Lakbay" : "the organizer"}`, decisionNote: reason }, now);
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
}

// ── traveler: answer a date change ─────────────────────────────────────────

/** After the organizer moved the dates: accept them, or cancel. Cancelling gives back everything paid. */
export function respondToDateChange(
  state: DbState,
  input: { bookingId: string; travelerId: string; accept: boolean; choice?: "refund" | "credit"; refundGcash?: string },
  now = nowOf(state),
): DbState {
  const s = clone(reconcile(state, now));
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (b.travelerId !== input.travelerId) throw new RuleError("This is not your booking.");
  const dc = b.dateChange;
  // A lapsed change (reconcile closed it on the start day) gets the "started" message below, not this one.
  if (!dc || (dc.status !== "open" && dc.status !== "lapsed")) throw new RuleError("There is no date change waiting for your answer.");
  if (b.status !== "awaiting_payment" && b.status !== "confirmed") throw new RuleError("This booking is no longer active.");
  if (!canAnswerDateChange(b, now)) throw new RuleError("The new trip dates have already started, so this date change can no longer be answered.");
  dc.respondedAt = iso(now);
  const lead = b.travelerNames[0];

  if (input.accept) {
    dc.status = "accepted";
    updateMovedBalance(b, pkg, now);
    // A paused hold gets a fresh 24 hours from the answer.
    if (b.holdExpiresAt) b.holdExpiresAt = iso(new Date(now.getTime() + HOLD_MS));
    log(b, "dates_accepted", "traveler", now, `${dc.newStart} to ${dc.newEnd}`);
    notify(s, pkg.organizerId, "New dates accepted", `${lead} accepted the new dates for ${pkg.content.name}.`, `/organizer/departures/${pkg.id}`, now);
    refreshPayment(s, b);
    return s;
  }

  const toCredit = input.choice === "credit";
  if (toCredit && b.release) throw new RuleError("The money was released to the organizer, so this refund comes back as cash.");
  // Cash goes to the number given right here, so the traveler is not asked again after cancelling.
  if (!toCredit && input.refundGcash !== undefined) {
    const number = gcashNumber(input.refundGcash);
    if (!number) throw new RuleError(PHONE_ERROR);
    b.refundGcash = number;
  }
  dc.status = "declined";
  const reason = "Declined the new trip dates";
  const paid = verifiedPaid(s.payments, b.id);
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = reason;
  b.cancelKind = "dates";
  log(b, "dates_declined", "traveler", now, reason);
  // Everything paid comes back, whatever the booking's own refund terms say: as cash, or as credit with no fee.
  let owed = paid > 0 ? approveFullRefund(s, b, { reason: "Traveler cancelled after the trip dates changed", decisionNote: reason }, now) : 0;
  const open = s.refunds.find((r) => r.bookingId === b.id && isOpenRefund(r));
  if (toCredit && owed > 0 && open && open.amount === owed) {
    open.status = "credited";
    issueCredit(s, b, owed, now);
    log(b, "refund_recorded", "traveler", now, "Taken as Lakbay credit.");
    notify(s, b.travelerId, "Lakbay credit added", `₱${owed.toLocaleString("en-PH")} of Lakbay credit is ready to use on any trip.`, "/wallet", now);
    owed = 0;
  }
  notify(
    s,
    pkg.organizerId,
    "Joiner cancelled after the date change",
    `${lead} cancelled ${pkg.content.name}. The slots are open again.${owed > 0 ? " A full refund is owed back." : ""}`,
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

/** The organizer or an admin acting on this refund; anyone else is refused. */
function refundActor(s: DbState, pkg: Package, actorId: string): "organizer" | "admin" {
  if (s.users.find((u) => u.id === actorId)?.role === "admin") return "admin";
  assertOrganizerOf(s, pkg, actorId);
  return "organizer";
}

/** Whoever holds the money sent it back outside the app and records the reference here. */
export function recordRefund(state: DbState, input: { refundId: string; actorId: string; reference: string; claimLinks?: string[]; payMongo?: boolean; accountId?: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const { r, b, pkg } = refundOf(s, input.refundId);
  const actor = refundActor(s, pkg, input.actorId);
  if (!isOpenRefund(r)) throw new RuleError(r.status === "recorded" ? "This refund was already sent." : "This refund is no longer open.");
  if (actor !== refundSender(b)) throw new RuleError(refundSender(b) === "admin" ? "Lakbay still holds this money, so Lakbay sends it." : "The money was released to the organizer, who sends it.");
  const reference = input.reference.trim();
  if (!reference) throw new RuleError("Enter the reference number of the money you sent.");
  const byPayMongo = input.payMongo && (actor === "admin" || reference.startsWith("TEST-REFUND-")) && payMongoNeedsNoNumber(s.payments.filter((p) => p.bookingId === b.id), s.refunds.filter((x) => x.bookingId === b.id));
  if (!b.refundGcash && !input.claimLinks?.length && !byPayMongo && r.amount > 0)
    throw new RuleError("The traveler has not given a GCash number for this refund yet.");
  if (input.accountId !== undefined) {
    if (actor !== "admin") throw new RuleError("Only Lakbay sends from a sending account.");
    if (!s.sendingAccounts?.some((a) => a.id === input.accountId)) throw new RuleError("That sending account was not found.");
    r.accountId = input.accountId;
  }
  if (input.claimLinks?.length) r.claimLinks = input.claimLinks;
  finishRefund(s, b, r, reference, actor, now);
  if (byPayMongo && reference.startsWith("TEST-REFUND-")) {
    notify(s, b.travelerId, "Refund simulated", pkg.content.name + ": test refund recorded. No money moved. Reference " + reference, "/bookings/" + b.id, now);
  } else notify(s, b.travelerId, "Refund sent", input.claimLinks?.length ? `${pkg.content.name}: open your booking and claim your refund within 3 days.` : `${pkg.content.name}: your refund was sent. Reference ${reference}.`, `/bookings/${b.id}`, now);
  refreshPayment(s, b);
  return s;
}

/** Marks a refund sent, returns any older credit part to its credit, and ends a booking that was still on. */
function finishRefund(s: DbState, b: Booking, r: Refund, reference: string, actor: "organizer" | "admin", now: Date) {
  r.status = "recorded";
  r.reference = reference;
  r.recordedAt = iso(now);
  const fundId = s.payments.find((p) => p.bookingId === b.id && p.method === "fund" && p.status === "verified")?.fundId;
  const credit = r.fundCredit ? s.credits?.find((f) => f.id === fundId) : undefined;
  if (credit) giveBack(credit, r.fundCredit!, now);
  log(b, "refund_recorded", actor, now, reference);
  endWithRefund(s, b, r, actor, now);
}

/** Only a live booking ends with its refund: extra money going back, or a finished trip, stays as it is. */
function endWithRefund(s: DbState, b: Booking, r: Refund, actor: Role, now: Date) {
  if (r.keepsBooking || (b.status !== "awaiting_payment" && b.status !== "confirmed")) return;
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.holdExpiresAt = null;
  b.holdReason = null;
  b.reason = b.reason ?? "Cancelled after a refund.";
  b.cancelKind = "refund";
  log(b, "cancelled", actor, now, b.reason);
}

// ── organizer: overdue balance ─────────────────────────────────────────────

/** Allowed only after the 3-day grace. The down payment is kept. (A week before departure Lakbay cancels it by itself.) */
export function cancelOverdueBooking(state: DbState, input: { bookingId: string; organizerId: string; reason: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  const pkg = packageOf(s, b.packageId);
  if (isSuspended(s, pkg.organizerId)) throw new RuleError("A suspended organizer can't cancel a booking for an unpaid balance.");
  assertOrganizerOf(s, pkg, input.organizerId);
  const payments = s.payments.filter((p) => p.bookingId === b.id);
  if (!canOrganizerCancelOverdue(b, payments, now))
    throw new RuleError("A booking can be cancelled for an overdue balance only after the 3-day grace period.");
  if (!input.reason.trim()) throw new RuleError("Give the joiner a reason.");
  // The down payment is not refundable (payment terms): Lakbay keeps it for the organizer. The seat can be sold again,
  // since this is before the forfeit day. A refund the traveler already asked for is left as it is.
  b.status = "cancelled";
  delete b.swap; // the new joiner's ID is only kept while a change can still be decided
  b.reason = input.reason.trim();
  b.cancelKind = "overdue";
  log(b, "cancelled", "organizer", now, b.reason);
  notify(s, b.travelerId, "Booking cancelled", `${pkg.content.name}: cancelled for an overdue balance. Your down payment is not refundable under the payment terms. ${b.reason}`, `/bookings/${b.id}`, now);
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
  // One notice per joiner, opening their own group page.
  const joiners = new Map(s.bookings.filter((b) => b.packageId === pkg.id && b.status === "confirmed").map((b) => [b.travelerId, b.id]));
  for (const [id, bookingId] of joiners) {
    notify(s, id, input.title.trim(), `${pkg.content.name}: ${input.text.trim()}`, `/bookings/${bookingId}/group`, now);
    s.notifications[0].announcement = true;
  }
  return s;
}

export function updateOrganizerProfile(
  state: DbState,
  input: { organizerId: string; brand: string; bio: string; gcashNumber: string },
): DbState {
  const s = clone(state);
  const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
  if (!input.brand.trim()) throw new RuleError("Enter your business or brand name.");
  o.brand = input.brand.trim();
  o.bio = input.bio.trim();
  o.gcashNumber = input.gcashNumber.trim();
  return s;
}

export interface VerificationDocsInput {
  organizerId: string;
  idDocName: string;
  permitDocName: string;
  dotDocName?: string;
  idDocData?: string | null;
  permitDocData?: string | null;
  dotDocData?: string | null;
}

export function submitVerificationDocs(state: DbState, input: VerificationDocsInput, now = nowOf(state)): DbState {
  const s = clone(state);
  const o = must(s.organizers.find((x) => x.userId === input.organizerId), "Organizer not found.");
  if (!input.idDocName || !input.permitDocName) throw new RuleError("Upload both a government ID and a business permit.");
  if (o.verification === "verified") throw new RuleError("You are already verified.");
  o.idDocName = input.idDocName;
  o.permitDocName = input.permitDocName;
  o.dotDocName = input.dotDocName || null;
  o.idDocData = input.idDocData ?? null;
  o.permitDocData = input.permitDocData ?? null;
  o.dotDocData = input.dotDocData ?? null;
  o.verification = "pending";
  o.verificationNote = undefined;
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Organizer to verify", `${o.brand} uploaded documents.`, "/admin/organizers", now);
  return s;
}

// ── accounts (email + password, a salted SHA-256 hash at demo level; the emailed 6-digit code is only for sign-up and forgot password) ──

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function signUp(
  state: DbState,
  input: { name: string; email: string; phone: string; role: "traveler" | "organizer"; brand?: string; salt: string; passwordHash: string; token?: string; seenAt?: string },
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
  const user: User = { id: nextId(s, "u"), name, email, phone: input.phone.trim(), role: input.role, salt: input.salt, passwordHash: input.passwordHash };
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
    });
  }
  return { state: startSession(s, user.id, input.token, false, input.seenAt), userId: user.id };
}

/** Signs this browser in. `token` names this sign-in, so the account's older one elsewhere ends. */
function startSession(s: DbState, userId: string, token?: string, stay?: boolean, seenAt?: string): DbState {
  return {
    ...s,
    sessionUserId: userId,
    sessionToken: token,
    sessionBefore: s.sessions?.[userId],
    signedOutElsewhere: undefined,
    signedOutIdle: undefined,
    staySignedIn: stay ? true : undefined,
    lastSeenAt: seenAt,
    sessions: token ? { ...s.sessions, [userId]: token } : s.sessions,
  };
}

/** Callers hash the typed password with the account's salt; this only compares strings. */
export function signIn(state: DbState, input: { email: string; passwordHash: string; token?: string; stay?: boolean; seenAt?: string }): { state: DbState; userId: string } {
  const email = input.email.trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === email);
  if (!user) throw new RuleError("Email or password is wrong.");
  if (!user.passwordHash) throw new RuleError("This account has no password yet. Choose Can't sign in? to set one.");
  if (user.passwordHash !== input.passwordHash) throw new RuleError("Email or password is wrong.");
  return { state: startSession(state, user.id, input.token, input.stay, input.seenAt), userId: user.id };
}

export const SAMPLE_PASSWORD_MESSAGE = "This account's password can't be changed. Sign up with your own email.";
export const isSampleEmail = (email: string) => email.trim().toLowerCase().endsWith(".test");

export function setPassword(state: DbState, input: { email: string; salt: string; passwordHash: string }): DbState {
  const s = clone(state);
  const email = input.email.trim().toLowerCase();
  const user = s.users.find((u) => u.email.toLowerCase() === email);
  if (!user) throw new RuleError("No account uses that email. Check the address or sign up.");
  if (isSampleEmail(user.email)) throw new RuleError(SAMPLE_PASSWORD_MESSAGE);
  user.salt = input.salt;
  user.passwordHash = input.passwordHash;
  return s;
}

export function dismissSignedOut(state: DbState): DbState {
  return state.signedOutElsewhere || state.signedOutIdle ? { ...state, signedOutElsewhere: undefined, signedOutIdle: undefined } : state;
}

export function signOut(state: DbState): DbState {
  return { ...state, sessionUserId: null, sessionToken: undefined, sessionBefore: undefined, signedOutElsewhere: undefined, signedOutIdle: undefined, staySignedIn: undefined, lastSeenAt: undefined };
}

export const PHONE_ERROR = "Enter a mobile number like +63 917 123 4567.";

export function updateProfile(state: DbState, input: { userId: string; name: string; phone: string }): DbState {
  const s = clone(state);
  const u = must(s.users.find((x) => x.id === input.userId), "Account not found.");
  if (input.name.trim().length < 2) throw new RuleError("Enter your full name.");
  const phone = input.phone.trim();
  // Checked only when it changes, so an old number never blocks a new name. Blank is allowed.
  if (phone && phone !== u.phone && !gcashNumber(phone)) throw new RuleError(PHONE_ERROR);
  u.name = input.name.trim();
  u.phone = phone;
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

/** The person has read a chat up to its newest message, and its message notifications. Nothing changes when there is neither. */
export function markChatRead(state: DbState, input: { userId: string; channel: string }): DbState {
  const newest = state.messages.filter((m) => m.channel === input.channel).reduce((t, m) => (m.createdAt > t ? m.createdAt : t), "");
  const had = state.users.find((x) => x.id === input.userId)?.chatReadAt?.[input.channel] ?? "";
  const newer = newest > had;
  const thread = `/messages?thread=${encodeURIComponent(input.channel)}`;
  // Travelers and organizers open the same conversation at their own address.
  const aboutIt = (n: { userId: string; href: string; read: boolean }) => n.userId === input.userId && (n.href === thread || n.href === `/organizer${thread}`) && !n.read;
  if (!newer && !state.notifications.some(aboutIt)) return state;
  const s = clone(state);
  const u = must(s.users.find((x) => x.id === input.userId), "Account not found.");
  if (newer) u.chatReadAt = { ...(u.chatReadAt ?? {}), [input.channel]: newest };
  s.notifications = s.notifications.map((n) => (aboutIt(n) ? { ...n, read: true } : n));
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

// ── joiner replacement ─────────────────────────────────────────────────────

/** Why a joiner on this booking can't be replaced right now (null = allowed). */
export function swapRefusal(state: DbState, bookingId: string, now = nowOf(state)): string | null {
  const b = state.bookings.find((x) => x.id === bookingId);
  const pkg = b && state.packages.find((p) => p.id === b.packageId);
  if (!b || !pkg) return "Booking not found.";
  if (b.status !== "confirmed") return "Only a confirmed booking can change joiners.";
  if (now.getTime() > endOfDay(daysBefore(pkg.content.startDate, SWAP_CLOSE_DAYS)).getTime())
    return `Joiner changes close ${SWAP_CLOSE_DAYS} days before departure.`;
  if (b.dateChange?.status === "open") return "Answer the date change first.";
  if (state.refunds.some((r) => r.bookingId === b.id && (isOpenRefund(r)))) return "A refund is open on this booking.";
  return null;
}

/** Longest ID file the shared record takes: a 300 KB PDF (or a photo shrunk to 200 KB) as a data URL. */
const SWAP_ID_MAX_CHARS = 420_000;
const SWAP_ID_TYPE = /^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/;

export function requestSwap(
  state: DbState,
  input: { bookingId: string; travelerId: string; index: number; name: string; birthdate: string; idFile?: { name: string; data: string } },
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
  if (input.index === 0 && (ageOn(d, today) ?? 0) < 18) throw new RuleError("The person booking must be 18 or older.");
  const idFile = input.idFile;
  if (!idFile || !idFile.name.trim() || !idFile.data) throw new RuleError("Upload the new joiner's ID.");
  if (!SWAP_ID_TYPE.test(idFile.data)) throw new RuleError("The ID must be a photo (JPG, PNG, WEBP) or a PDF.");
  if (idFile.data.length > SWAP_ID_MAX_CHARS) throw new RuleError("The ID file is too large. Use a photo under 200 KB or a PDF under 300 KB.");
  // The seat keeps the price it was booked at, so the newcomer must fall in a band that costs the same.
  const c = packageOf(s, b.packageId).content;
  const booked = b.seatPrices?.[input.index];
  if (booked !== undefined && ageBand(d, c.startDate) !== ageBand(b.travelerBirthdates?.[input.index] ?? "", c.startDate) && seatPrice(c, d) !== booked)
    throw new RuleError("That joiner falls under a different price for their age, so they can't take this seat.");
  b.swap = { index: input.index, name, birthdate: d, requestedAt: iso(now), idFile: { name: idFile.name.trim().slice(0, 120), data: idFile.data } };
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

// ── transport tickets (booked by the organizer outside Lakbay) ─────────────

/**
 * Records that the organizer sent the traveler their transport ticket: emailed through /api/ticket, or
 * sent another way (fileName SELF_SENT_TICKET). Sending again replaces the date and clears an earlier claim.
 * The in-app notice has its own title, not in EMAILED: the route already emailed the ticket itself.
 */
export function markTicketSent(state: DbState, input: { bookingId: string; organizerId: string; fileName: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const refusal = ticketRefusal(s, input.bookingId, input.organizerId);
  if (refusal) throw new RuleError(refusal);
  const fileName = input.fileName.trim().slice(0, 120);
  if (!fileName) throw new RuleError("Name the ticket file.");
  const b = bookingOf(s, input.bookingId);
  b.ticket = { fileName, sentAt: iso(now) };
  const name = packageOf(s, b.packageId).content.name;
  notify(
    s,
    b.travelerId,
    "Transport ticket sent",
    fileName === SELF_SENT_TICKET ? `${name}: your organizer sent your transport ticket.` : `${name}: your organizer emailed your transport ticket. Check your inbox.`,
    `/bookings/${b.id}`,
    now,
  );
  return s;
}

/** The traveler confirmed they have the ticket. Only after it was sent. */
export function markTicketClaimed(state: DbState, input: { bookingId: string; organizerId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  const b = bookingOf(s, input.bookingId);
  ownPackage(s, b.packageId, input.organizerId);
  if (!b.ticket) throw new RuleError("Send the ticket first.");
  b.ticket = { ...b.ticket, claimedAt: iso(now) };
  return s;
}

// ── admin ──────────────────────────────────────────────────────────────────

function assertAdmin(s: DbState, adminId: string) {
  if (s.users.find((u) => u.id === adminId)?.role !== "admin") throw new RuleError("Only an administrator can do that.");
}

/** An account Lakbay sends refunds from. Only an admin manages them. */
export function saveSendingAccount(state: DbState, input: { actorId: string; name: string; number: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.actorId);
  const name = input.name.trim();
  if (!name) throw new RuleError("Give the account a name.");
  const number = gcashNumber(input.number.trim());
  if (!number) throw new RuleError(PHONE_ERROR);
  s.sendingAccounts = [...(s.sendingAccounts ?? []), { id: nextId(s, "sa"), kind: "gcash", name, number }];
  audit(s, input.actorId, "Added a sending account", name, now);
  return s;
}

export function removeSendingAccount(state: DbState, input: { actorId: string; id: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.actorId);
  const a = must(s.sendingAccounts?.find((x) => x.id === input.id), "Account not found.");
  s.sendingAccounts = s.sendingAccounts!.filter((x) => x.id !== input.id);
  audit(s, input.actorId, "Removed a sending account", a.name, now);
  return s;
}

export function reviewOrganizer(
  state: DbState,
  input: { adminId: string; organizerId: string; approve: boolean; note?: string },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, input.approve ? "Verified an organizer" : "Sent organizer documents back", s.organizers.find((o) => o.userId === input.organizerId)?.brand ?? input.organizerId, now, input.organizerId);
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

/** Where and when to meet changed: everyone with an active booking is told. */
function noticeMeetingChange(s: DbState, pkg: Package, before: PackageContent, now: Date) {
  const c = pkg.content;
  if (before.meetingPoint === c.meetingPoint && before.callTime === c.callTime) return;
  for (const b of s.bookings.filter((x) => x.packageId === pkg.id && (x.status === "awaiting_payment" || x.status === "confirmed")))
    notify(s, b.travelerId, "Meeting details changed", `${c.name}: meet at ${c.meetingPoint}${c.callTime ? `, call time ${formatTime(c.callTime)}` : ""}.`, `/bookings/${b.id}`, now);
}

function updateMovedBalance(b: Booking, pkg: Package, now: Date) {
  // The new due date, never one already behind the traveler.
  const today = manilaDate(now);
  const due = balanceDueFor(pkg.content);
  b.balanceDueDate = due < today ? today : due;
  // Overdue notice and balance reminder were about the old due date: let them go out again for the new one.
  b.overdueNotifiedAt = undefined;
  if (b.remindersSent) b.remindersSent = b.remindersSent.filter((r) => r !== "balance-3d");
}

/** People who already booked did not agree to new dates: they accept, or cancel for a full refund. */
function offerDateChange(s: DbState, pkg: Package, before: PackageContent, now: Date, reason?: string, cause?: "minimum" | "calamity") {
  pkg.minAlertAt = undefined;
  for (const b of s.bookings.filter((x) => x.packageId === pkg.id && (x.status === "awaiting_payment" || x.status === "confirmed"))) {
    updateMovedBalance(b, pkg, now);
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
      ...(cause ? { cause } : {}),
    };
    const choice = verifiedPaid(s.payments, b.id) > 0 ? "Accept the new dates, or cancel for a full refund." : "Accept the new dates, or cancel your booking.";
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
 * every booked traveler gets to accept the new dates or cancel (everything paid goes back).
 * The balance due date moves with the trip. The admins are told.
 */
export function rescheduleDeparture(
  state: DbState,
  input: { packageId: string; organizerId: string; startDate: string; endDate: string; reason: string; cause?: "minimum" | "calamity" | "other" },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  const pkg = ownPackage(s, input.packageId, input.organizerId);
  if (pkg.status !== "published") throw new RuleError("Only a published departure can be rescheduled.");
  if (isSuspended(s, pkg.organizerId)) throw new RuleError("A suspended organizer can't move a departure.");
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
  // The package keeps the 30-day rule; a traveler accepting a late move gets today instead (respondToDateChange).
  const latest = daysBefore(input.startDate, BALANCE_DAYS);
  if (balance && balance > latest) balance = latest;

  // The organizer names the reason; too few paid joiners is also picked up on its own.
  const cause: "minimum" | "calamity" | undefined =
    input.cause === "calamity" ? "calamity" : input.cause === "minimum" || !minimumStatus(pkg, s.bookings, s.payments).reached ? "minimum" : undefined;
  pkg.content = { ...before, startDate: input.startDate, endDate: input.endDate, balanceDueDate: balance };
  (pkg.reschedules ??= []).push({
    at: iso(now),
    oldStart: before.startDate,
    oldEnd: before.endDate,
    newStart: input.startDate,
    newEnd: input.endDate,
    reason,
  });
  offerDateChange(s, pkg, before, now, reason, cause);
  for (const u of s.users.filter((x) => x.role === "admin"))
    notify(s, u.id, "Departure rescheduled", `${pkg.content.name} moved to ${input.startDate}: ${reason}`, "/admin/listings", now);
  return s;
}

/** Approves a new package (pending_review → published) or a waiting edit (pendingEdit becomes the public version). */
export function approvePackage(state: DbState, input: { adminId: string; packageId: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, "Approved a listing", packageOf(s, input.packageId).content.name, now, input.packageId);
  const pkg = packageOf(s, input.packageId);
  const org = must(s.organizers.find((o) => o.userId === pkg.organizerId), "Organizer not found.");
  if (pkg.status === "pending_review") {
    if (org.verification !== "verified") throw new RuleError("Verify the organizer before approving their package.");
    const incomplete = missingForPublish(pkg.content, now);
    if (incomplete.length) throw new RuleError(`This package is incomplete (${incomplete.join(", ")}). Send it back with a note.`);
    pkg.status = "published";
    pkg.reviewNote = undefined;
    notify(s, pkg.organizerId, "Package approved", `${pkg.content.name} is now live.`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  if (pkg.status === "published" && pkg.pendingEdit) {
    if (pkg.pendingEdit.totalSlots < slotsTaken(s.bookings, s.payments, pkg.id))
      throw new RuleError(`${slotsTaken(s.bookings, s.payments, pkg.id)} slots are now booked, more than this edit allows (${pkg.pendingEdit.totalSlots}). Send it back with a note.`);
    if (datesLocked(pkg, pkg.pendingEdit, now)) throw new RuleError(`${STARTED_DATES} Send this edit back with a note.`);
    const incomplete = missingForPublish(pkg.pendingEdit, pkg.content.startDate !== pkg.pendingEdit.startDate || pkg.content.balanceDueDate !== pkg.pendingEdit.balanceDueDate ? now : undefined);
    if (incomplete.length) throw new RuleError(`This edit is incomplete (${incomplete.join(", ")}). Send it back with a note.`);
    const before = pkg.content;
    pkg.content = pkg.pendingEdit; // existing bookings keep their snapshots
    pkg.pendingEdit = null;
    pkg.reviewNote = undefined;
    if (datesChanged(before, pkg.content)) offerDateChange(s, pkg, before, now);
    noticeMeetingChange(s, pkg, before, now);
    notify(s, pkg.organizerId, "Edit approved", `Your changes to ${pkg.content.name} are live. New bookings use the new details.`, `/organizer/packages/${pkg.id}`, now);
    return s;
  }
  throw new RuleError("Nothing is waiting for approval on this package.");
}

export function rejectPackage(state: DbState, input: { adminId: string; packageId: string; note: string }, now = nowOf(state)): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, "Sent a listing back", packageOf(s, input.packageId).content.name, now, input.packageId);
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

export type ReportOutcome = "note" | "refund" | "warn" | "suspend";

export function resolveReport(
  state: DbState,
  input: { adminId: string; reportId: string; resolution: string; outcome?: ReportOutcome },
  now = nowOf(state),
): DbState {
  const s = clone(state);
  assertAdmin(s, input.adminId);
  audit(s, input.adminId, "Resolved a report", `Report ${input.reportId}`, now);
  const r = must(s.reports.find((x) => x.id === input.reportId), "Report not found.");
  if (r.status === "resolved") throw new RuleError("This report is already resolved.");
  if (!input.resolution.trim()) throw new RuleError("Write a resolution note.");
  r.status = "resolved";
  r.resolution = input.resolution.trim();
  r.resolvedAt = iso(now);
  if (input.outcome === "refund") {
    if (!r.bookingId) throw new RuleError("A refund needs a booking. This report is about a listing.");
    const b = bookingOf(s, r.bookingId);
    if (!approveFullRefund(s, b, { reason: "Report upheld by Lakbay", decisionNote: r.resolution }, now))
      throw new RuleError("Nothing paid on this booking is left to refund.");
    const trip = packageOf(s, b.packageId).content;
    if ((b.status === "awaiting_payment" || b.status === "confirmed") && now.getTime() <= endOfDay(trip.endDate).getTime()) {
      b.status = "cancelled";
      delete b.swap; // the new joiner's ID is only kept while a change can still be decided
      b.holdExpiresAt = null;
      b.holdReason = null;
      b.reason = r.resolution;
      b.cancelKind = "refund";
      log(b, "cancelled", "admin", now, r.resolution);
    }
    // The money goes back, so a seat kept empty for a given-up booking opens again.
    delete b.seatsKept;
    refreshPayment(s, b);
  } else if (input.outcome === "warn" || input.outcome === "suspend") {
    const packageId = r.packageId ?? (r.bookingId ? bookingOf(s, r.bookingId).packageId : null);
    const organizerId = packageOf(s, must(packageId, "This report names no trip.")).organizerId;
    if (input.outcome === "suspend") suspend(s, organizerId, r.resolution, now);
    else notify(s, organizerId, "Warning from Lakbay", r.resolution, "/organizer/disputes", now);
  }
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
    const from = isOrganizer ? (s.organizers.find((o) => o.userId === author.id)?.brand ?? author.name) : author.name;
    notifyMessage(s, to, from, `${pkg.content.name}: ${text.slice(0, 80)}`, href, now);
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
