import { canAnswerDateChange, type BookingView, isOpenRefund } from "@/lib/db/repo";
import { formatDate, formatPeso } from "@/lib/format";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { lateClosedWords } from "./late-review-words";

/**
 * The booking journey, the same four steps everywhere a booking appears:
 * Book → Pay → Payment confirmed → Confirmed. There is no approval.
 * Current step = filled node with a ring and the word "Now"; orange only when
 * it is the traveler's turn. Terminal states end the line with an X.
 */
export const JOURNEY_STEPS = [
  { long: "Book", short: "Book" },
  { long: "Pay with GCash QR", short: "Pay" },
  { long: "Payment confirmed", short: "Check" },
  { long: "Confirmed", short: "Confirmed" },
] as const;

const STEP = { book: 0, pay: 1, verify: 2, confirmed: 3, done: JOURNEY_STEPS.length } as const;
const LAST = JOURNEY_STEPS.length - 1;

const AUTO_VERIFIED = { long: "Verified automatically", short: "Verify" } as const;

export interface Journey {
  /** Index of the current step, 0–3. 4 (the number of steps) = every step done. */
  current: number;
  ended?: { at: number; label: string; tone: "danger" | "neutral" };
  /** "you" = the person looking at the screen. "joiner" is the organizer's view of a traveler's turn. */
  waitingOn: "you" | "organizer" | "lakbay" | "joiner" | "none";
  /** Who is waiting on whom, in one sentence. */
  now: string;
  next?: string;
  /** The first payment was by QR, so PayMongo confirmed it and nobody at Lakbay checked it. */
  autoVerified?: boolean;
}

/** Before a booking exists (the request form). */
export function requestJourney(organizer: string): Journey {
  return {
    current: STEP.book,
    waitingOn: "you",
    now: "Your turn: say who's going and how you'll pay.",
    next: `Then pay within 24 hours to take your seats with ${organizer}. Nothing is held until you pay.`,
  };
}

function activeBooking(v: Pick<BookingView, "booking">): boolean {
  const s = v.booking.status;
  return s === "awaiting_payment" || s === "confirmed";
}

/**
 * A date change the traveler can still answer, on a booking that is still active. Answering stops on
 * the new start day (Manila), even before reconcile marks the change lapsed.
 */
export function dateChangeOpen(v: Pick<BookingView, "booking" | "dateChange">, now: Date): boolean {
  return v.dateChange?.status === "open" && canAnswerDateChange(v.booking, now) && activeBooking(v);
}

/**
 * A date change on an active booking that closed without an answer: marked lapsed, or still marked
 * open but past the moment it could be answered. The booking stays on the new dates.
 */
export function dateChangeLapsed(v: Pick<BookingView, "booking" | "dateChange">, now: Date): boolean {
  const dc = v.dateChange;
  if (!dc || !activeBooking(v)) return false;
  return dc.status === "lapsed" || (dc.status === "open" && !canAnswerDateChange(v.booking, now));
}

/**
 * The traveler gave up a paid seat that had no refund (non-refundable, or the window closed).
 * Money was paid and stays with the organizer, so it is never "nothing was paid" nor "a refund is coming".
 */
export function gaveUpSeat(v: Pick<BookingView, "seatGivenUp">): boolean {
  return v.seatGivenUp;
}

/** Who recorded the last refund as sent, read from the booking's history. */
function recordedBy(v: BookingView): string | undefined {
  return [...v.booking.timeline].reverse().find((e) => e.kind === "refund_recorded")?.actor;
}

export function journeyOf(v: BookingView, now: Date): Journey {
  const first = v.payments.filter((p) => p.status === "verified").sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))[0];
  return { ...stepsOf(v, now), autoVerified: first?.method === "qr" };
}

function stepsOf(v: BookingView, now: Date): Journey {
  const b = v.booking;
  const org = v.trip.organizer.brand;
  const had = (k: string) => b.timeline.some((e) => e.kind === k);
  const submitted = v.payments.some((p) => p.status === "submitted");
  const openRefund = v.refunds.find(isOpenRefund);

  // Suspended organizer: nothing is owed or "all set" until it is lifted (or the traveler leaves).
  if (v.organizerSuspended && !openRefund)
    return {
      current: b.status === "awaiting_payment" ? (submitted ? STEP.verify : STEP.pay) : STEP.done,
      waitingOn: "lakbay",
      now: `${org} is suspended. You can wait, or cancel and get back everything you paid.`,
    };

  // The organizer moved the dates: nothing moves (no payment) until the traveler answers.
  if (dateChangeOpen(v, now))
    return {
      current: b.status === "awaiting_payment" ? (submitted ? STEP.verify : STEP.pay) : STEP.done,
      waitingOn: "you",
      now: `Your turn: the trip dates changed. Accept the new dates, or cancel${v.paid > 0 && v.dateRefund ? " for a full refund" : ""}.`,
      next: "Payments pause until you answer.",
    };

  // A payment checked after departure: nothing is asked of the traveler until Lakbay decides.
  if (v.lateReviewWaiting && !openRefund && (b.status === "awaiting_payment" || b.status === "confirmed"))
    return {
      current: b.status === "awaiting_payment" ? STEP.verify : STEP.done,
      waitingOn: "lakbay",
      now: "Lakbay is reviewing a payment checked after the trip started.",
      next: b.status === "awaiting_payment" ? "The booking was not fully paid, so it closes once Lakbay decides." : "Lakbay posts the decision and the reason here.",
    };

  switch (b.status) {
    case "awaiting_payment":
      if (submitted)
        return {
          current: STEP.verify,
          waitingOn: "lakbay",
          now: "Waiting on Lakbay to verify your receipt.",
          next: "Once it checks out, your booking is confirmed.",
        };
      if (v.seatRoom !== null)
        return {
          current: STEP.pay,
          waitingOn: "you",
          now: v.seatRoom === 0 ? "This trip is full, so this booking can't be paid." : `Only ${v.seatRoom} slot${v.seatRoom === 1 ? "" : "s"} left, fewer than this booking needs, so it can't be paid.`,
          next: "Don't send any money.",
        };
      return {
        current: STEP.pay,
        waitingOn: "you",
        now:
          b.paymentStatus === "receipt_rejected"
            ? "Your turn: your receipt was rejected. Pay again with a GCash QR code."
            : `Your turn: send ${v.nextRequired ? formatPeso(v.nextRequired.amount) : "the payment"} to Lakbay.`,
        next: "Your seats are taken once your payment is in. Then PayMongo confirms it and you're confirmed.",
      };
    case "confirmed":
      if (openRefund)
        return openRefund.status === "requested"
          ? { current: STEP.done, waitingOn: "organizer", now: `Refund requested. Waiting on ${org} to decide.` }
          : { current: STEP.done, waitingOn: openRefund.status === "approved" && b.release ? "organizer" : "lakbay", now: openRefund.status === "approved" ? "Refund approved. Waiting for the money to be sent." : "Refund requested. Waiting on Lakbay to approve it." };
      if (submitted) return { current: STEP.done, waitingOn: "lakbay", now: "Confirmed. Lakbay is checking your balance receipt." };
      if (v.nextRequired?.kind === "balance")
        return {
          current: STEP.done,
          waitingOn: "you",
          now: v.overdue
            ? `Confirmed, but the balance of ${formatPeso(v.remaining)} is overdue. Pay it now.`
            : `Confirmed. Pay the balance of ${formatPeso(v.remaining)} by ${formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}.`,
        };
      return { current: STEP.done, waitingOn: "none", now: "Confirmed and fully paid. Nothing to do until the trip." };
    case "completed":
      return { current: STEP.done, waitingOn: "none", now: "Trip completed." };
    case "declined":
      // Only older bookings: organizers no longer approve or decline.
      return {
        current: STEP.pay,
        ended: { at: STEP.pay, label: "Declined", tone: "danger" },
        waitingOn: "none",
        now: `${org} declined this request. Nothing was charged.`,
      };
    case "expired":
      return {
        current: STEP.pay,
        ended: { at: STEP.pay, label: "Expired", tone: "neutral" },
        waitingOn: "none",
        now: "No payment arrived within 24 hours, so the booking expired.",
      };
    case "cancelled": {
      const at = had("receipt_verified") ? STEP.confirmed : STEP.pay;
      const recorded = v.refunds.find((r) => r.status === "recorded");
      const approved = v.refunds.find((r) => r.status === "approved");
      const requested = v.refunds.find((r) => r.status === "requested");
      const checking = v.refunds.find((r) => r.status === "organizer_approved");
      return {
        current: at,
        ended: { at, label: "Cancelled", tone: "neutral" },
        waitingOn: checking || (approved && !b.release) ? "lakbay" : approved || requested ? "organizer" : "none",
        now: recorded
          ? `This booking was cancelled. ${recordedBy(v) === "admin" ? "Lakbay" : org} recorded a ${formatPeso(recorded.amount)} refund.`
          : approved
            ? `This booking was cancelled. Waiting on ${b.release ? org : "Lakbay"} to send your ${formatPeso(approved.amount)} refund.`
            : checking
              ? `This booking was cancelled. Waiting on Lakbay to approve your ${formatPeso(checking.amount)} refund.`
            : requested
              ? `This booking was cancelled. Waiting on ${org} to decide your refund.`
              : b.cancelKind === "rebook"
                ? "You moved this booking to another date. What you paid went with it."
                : v.credit
                ? `This booking was cancelled. ${formatPeso(v.credit.total)} became Lakbay credit for any trip.`
                : gaveUpSeat(v)
                ? `${b.cancelKind === "dates" ? "You cancelled after the date change" : "You gave up your seat"}. The ${formatPeso(v.paid)} you paid is not refunded under this booking's terms.`
                : b.cancelKind === "full"
                ? submitted
                  ? "The trip filled up before your payment, so this booking was closed. Lakbay is checking your receipt and refunds all of it once it is verified."
                  : `The trip filled up before your payment arrived, so this booking was closed.${v.paid > 0 ? ` All ${formatPeso(v.paid)} is owed back to you.` : ""}`
                : b.cancelKind === "late_review" && lateClosedWords(v.payments, v.refunds, v.paid, false)
                ? `This booking was closed. ${lateClosedWords(v.payments, v.refunds, v.paid, false)}`
                : v.paid > 0
                ? "This booking was cancelled. Money paid goes through the refund steps."
                : "This booking was cancelled.",
      };
    }
  }
}

/**
 * The same four steps from the organizer's side: "you" is the organizer, and
 * the traveler's turn reads "Waiting on joiner". Same words, other chair.
 */
export function organizerJourneyOf(v: BookingView, now: Date): Journey {
  const t = journeyOf(v, now);
  const b = v.booking;
  const lead = b.travelerNames[0] ?? "The joiner";
  const submitted = v.payments.some((p) => p.status === "submitted");
  const openRefund = v.refunds.find(isOpenRefund);
  if (t.ended) {
    const refund = v.refunds.find((r) => r.status === "approved" && b.release);
    return refund
      ? { ...t, waitingOn: "you", ended: t.ended, now: `Cancelled. Send the ${formatPeso(refund.amount)} refund, then record it.` }
      : {
          ...t,
          now:
            t.ended.label === "Declined"
              ? "You declined this request."
              : t.ended.label === "Expired"
                ? "No payment arrived within 24 hours, so the booking expired."
                : gaveUpSeat(v)
                  ? `${lead} ${b.cancelKind === "dates" ? "cancelled after the date change" : "gave up the seat"}. The ${formatPeso(v.paid)} paid stays with you; no refund is due under the booking's terms.`
                  : "This booking was cancelled.",
        };
  }
  if (dateChangeOpen(v, now))
    return { ...t, waitingOn: "joiner", now: `Waiting on ${lead} to accept the new dates or cancel${v.paid > 0 && v.dateRefund ? " for a full refund" : ""}.`, next: undefined };
  if (openRefund) {
    const send = openRefund.status === "approved" && !!b.release;
    return {
      ...t,
      waitingOn: openRefund.status === "requested" || send ? "you" : "lakbay",
      now:
        openRefund.status === "requested"
          ? `${lead} asked for a refund. Your turn to decide.`
          : send
            ? "Refund approved. Send it, then record it."
            : "Refund waiting on Lakbay.",
      next: undefined,
    };
  }
  if (v.lateReviewWaiting && (b.status === "awaiting_payment" || b.status === "confirmed"))
    return {
      ...t,
      waitingOn: "lakbay",
      now: `Waiting on Lakbay: ${lead}'s payment was checked after the trip started and is under review.`,
      next: b.status === "awaiting_payment" ? "The booking was not fully paid, so it closes once Lakbay decides." : undefined,
    };
  switch (b.status) {
    case "awaiting_payment":
      return submitted
        ? { ...t, waitingOn: "lakbay", now: "Waiting on Lakbay to check the receipt.", next: "Verifying it confirms the booking." }
        : {
            ...t,
            waitingOn: "joiner",
            now:
              v.seatRoom !== null
                ? `The trip filled before ${lead} paid, so this booking can't be paid. It expires by itself.`
                : b.paymentStatus === "receipt_rejected"
                  ? `Waiting on ${lead} to pay again.`
                  : `Waiting on ${lead} to pay.`,
            next: undefined,
          };
    case "confirmed":
      if (submitted) return { ...t, waitingOn: "lakbay", now: "Confirmed. Lakbay is checking the balance receipt." };
      if (v.nextRequired?.kind === "balance")
        return {
          ...t,
          waitingOn: "joiner",
          now: v.overdue ? `Confirmed, but the ${formatPeso(v.remaining)} balance is overdue.` : `Confirmed. Waiting on the ${formatPeso(v.remaining)} balance by ${formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}.`,
        };
      return { ...t, waitingOn: "none", now: "Confirmed and fully paid." };
    default:
      return t;
  }
}

type StepState = "done" | "current" | "ended" | "todo" | "skipped";

function stateOf(i: number, j: Journey): StepState {
  if (j.ended) {
    if (i < j.ended.at) return "done";
    if (i === j.ended.at) return "ended";
    return "skipped";
  }
  if (i < j.current) return "done";
  if (i === j.current) return "current";
  return "todo";
}

const SR: Record<StepState, string> = {
  done: "done",
  current: "now",
  ended: "ended here",
  todo: "not yet",
  skipped: "will not happen",
};

export function BookingProgress({
  journey,
  className,
  headingId,
  showNext = true,
}: {
  journey: Journey;
  className?: string;
  headingId?: string;
  showNext?: boolean;
}) {
  const j = journey;
  const allDone = !j.ended && j.current >= JOURNEY_STEPS.length;
  return (
    <section aria-labelledby={headingId ?? "journey-h"} className={cx("rounded-lg border border-line bg-card px-1.5 pb-4 pt-3.5 shadow-paper max-[24rem]:px-1 sm:px-5", className)}>
      {/* px-1.5 on phones so the labels fit at 360px without breaking words */}
      <h2 id={headingId ?? "journey-h"} className="sr-only">
        Booking progress
      </h2>
      <ol className="grid grid-cols-4">
        {JOURNEY_STEPS.map((step, i) => {
          const s = i === STEP.verify && j.autoVerified ? AUTO_VERIFIED : step;
          const st = stateOf(i, j);
          const yours = st === "current" && j.waitingOn === "you";
          const label = st === "ended" && j.ended ? j.ended.label : null;
          return (
            <li
              key={step.long}
              className="journey-step relative flex min-w-0 flex-col items-center gap-1.5 text-center"
              data-state={st}
              data-yours={yours || undefined}
              data-end={st === "ended" ? j.ended?.tone : undefined}
              aria-current={st === "current" ? "step" : undefined}
            >
              <span className="journey-node relative z-[1]" aria-hidden="true">
                {st === "done" || (allDone && i === LAST) ? (
                  <Icon name="check" size={15} />
                ) : st === "ended" ? (
                  <Icon name="x" size={15} />
                ) : (
                  i + 1
                )}
              </span>
              <span
                className={cx(
                  "max-w-full text-xs leading-tight tracking-[-0.01em] max-[24rem]:max-w-none max-[24rem]:whitespace-nowrap max-[24rem]:tracking-[-0.03em] max-[22.5rem]:text-[0.75rem] sm:text-sm sm:tracking-normal",
                  st === "current" || st === "ended" ? "font-bold text-ink" : st === "done" ? "font-medium text-ink-2" : "text-ink-3",
                  st === "skipped" && "line-through decoration-line-3",
                )}
              >
                <span className="sm:hidden">{label ?? s.short}</span>
                <span className="hidden sm:inline">{label ?? s.long}</span>
                <span className="sr-only">
                  {label ? ` (${s.long})` : ""}, step {i + 1} of {JOURNEY_STEPS.length}, {SR[st]}
                </span>
              </span>
              {st === "current" ? (
                <span
                  aria-hidden="true"
                  className={cx(
                    "rounded-sm px-1 font-mono text-[0.6875rem] font-semibold uppercase leading-4 tracking-wide",
                    yours ? "bg-sun-wash text-sun-ink" : "bg-harbor-wash text-harbor-ink",
                  )}
                >
                  {yours ? "You" : "Them"}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {showNext ? (
        <div className="mx-1.5 mt-3.5 flex flex-wrap items-start gap-x-2.5 gap-y-1.5 border-t border-line pt-3 sm:mx-0">
          <WaitingChip journey={j} />
          <p className="min-w-0 flex-1 basis-[16rem] text-[0.9375rem] leading-snug">
            <span className="font-semibold">{j.now}</span>
            {j.next ? <span className="text-ink-2"> {j.next}</span> : null}
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function WaitingChip({ journey: j }: { journey: Journey }) {
  if (j.ended)
    return (
      <span className="inline-flex flex-none items-center gap-1 rounded-sm border border-line-2 bg-paper-2 px-1.5 text-sm font-semibold text-ink-2">
        <Icon name="flag" size={14} />
        Ended
      </span>
    );
  if (j.waitingOn === "you")
    return (
      <span className="inline-flex flex-none items-center gap-1 rounded-sm border border-sun/35 bg-sun-wash px-1.5 text-sm font-semibold text-sun-ink">
        <Icon name="arrow-right" size={14} />
        Your turn
      </span>
    );
  if (j.waitingOn === "organizer" || j.waitingOn === "lakbay")
    return (
      <span className="inline-flex flex-none items-center gap-1 rounded-sm border border-harbor/25 bg-harbor-wash px-1.5 text-sm font-semibold text-harbor-ink">
        <Icon name="clock" size={14} />
        Waiting on {j.waitingOn === "lakbay" ? "Lakbay" : "organizer"}
      </span>
    );
  if (j.waitingOn === "joiner")
    return (
      <span className="inline-flex flex-none items-center gap-1 rounded-sm border border-harbor/25 bg-harbor-wash px-1.5 text-sm font-semibold text-harbor-ink">
        <Icon name="clock" size={14} />
        Waiting on joiner
      </span>
    );
  return (
    <span className="inline-flex flex-none items-center gap-1 rounded-sm border border-ok/25 bg-ok-wash px-1.5 text-sm font-semibold text-ok">
      <Icon name="check" size={14} />
      All set
    </span>
  );
}

/** Bookings list: a segment per step, with the step in words beside it. */
export function JourneyMeter({ journey: j }: { journey: Journey }) {
  const step = j.ended ? j.ended.at : Math.min(j.current, LAST);
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className="flex gap-0.5">
        {JOURNEY_STEPS.map((s, i) => {
          const st = stateOf(i, j);
          return (
            <span
              key={s.long}
              className={cx(
                "h-1.5 w-3.5 rounded-full",
                st === "done" || (!j.ended && j.current >= STEP.done)
                  ? "bg-harbor"
                  : st === "current"
                    ? j.waitingOn === "you"
                      ? "bg-sun"
                      : "bg-harbor-ink/60"
                    : st === "ended"
                      ? j.ended?.tone === "danger"
                        ? "bg-danger"
                        : "bg-ink-3"
                      : "bg-line-2",
              )}
            />
          );
        })}
      </span>
      <span className="font-mono text-xs tabular text-ink-3">
        {j.ended ? `${j.ended.label} at step ${step + 1}` : j.current >= STEP.done ? `${STEP.done} of ${STEP.done}` : `Step ${step + 1} of ${STEP.done}`}
      </span>
    </span>
  );
}
