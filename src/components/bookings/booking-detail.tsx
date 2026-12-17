"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PHONE_ERROR,
  REFUND_DAYS,
  gcashNumber,
  bookingView,
  chatStatus,
  currentUser,
  daysUntil,
  dmChannel,
  nowOf,
  seatReleaseRefusal,
  rebookRefusal,
  bookingRefundEligibility,
  repo,
  reviewOf,
  travelerReports,
  useDb,
  type Refund,
  type Review,
  type TravelerReportRow,
  type BookingView,
  type NextActionKind,
  type TimelineEvent, isOpenRefund, refundSender, creditPreview, creditUsed, SELF_SENT_TICKET
} from "@/lib/db/repo";
import { formatDate, formatDateTime, formatDateRange, formatPeso, formatTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { Field, Input } from "@/components/ui/field";
import { ConfirmNumberDialog } from "./confirm-number-dialog";
import { errorText } from "@/components/organizer/kit";
import { StatusChip, Chip } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Icon, type IconName } from "@/components/ui/icon";
import { Card, EmptyState, Loading, Money, Mono, Notice, Skeleton } from "@/components/ui/surface";
import { Timeline, type TimelineItem } from "@/components/ui/timeline";
import { splitDestination } from "@/components/trips/trip-meta";
import { SignInGate } from "@/components/account/session";
import { ReportAction } from "@/components/reports/report-dialog";
import { ReviewQuote } from "@/components/ui/rating";
import { threadHref } from "@/components/messages/messages-view";
import { BookingProgress, dateChangeLapsed, dateChangeOpen, gaveUpSeat, journeyOf } from "./booking-progress";
import { RefundSteps } from "./refund-steps";
import { REFUND_STATUS, RefundChip } from "./refund-chip";
import { RefundChoice } from "./refund-choice";
import { TripChecklist } from "./trip-checklist";
import { SwapJoiner } from "./swap-joiner";
import { EVENT, KIND_LABEL, eventNote, methodLabel } from "./booking-labels";
import { ChatBadge } from "./chat-badge";
import { lateClosedWords, lateReviewClosedNote, lateReviewWords, refundOriginWords } from "./late-review-words";
import { leavesLabel } from "./leaves";

const CTA: Partial<Record<NextActionKind, string>> = {
  pay: "Pay for your trip",
  trip_full: "See why",
  reupload: "Pay again",
  pay_balance: "Pay the balance",
  review: "Review this trip",
  ready: "Open the group page",
  find_trip: "Find another trip",
  respond_dates: "Answer the date change",
};

function actorLabel(actor: TimelineEvent["actor"], v: BookingView): string {
  if (actor === "traveler") return "You";
  if (actor === "organizer") return v.trip.organizer.brand;
  if (actor === "admin") return "Lakbay admin";
  return "Lakbay";
}

function expiredWhy(v: BookingView): string {
  if (v.booking.reason) return v.booking.reason;
  // The expiry wrote its reason on the timeline (older bookings may say the organizer did not answer).
  const note = [...v.booking.timeline].reverse().find((e) => e.kind === "expired")?.note;
  return note ?? "No payment arrived within 24 hours, so the booking expired.";
}

/** Why a cancelled booking ended, in the traveler's words, with the organizer's reason split out. */
function cancelStory(v: BookingView): { title: string; reason: string | null; byOrganizer: boolean; label?: string } {
  const reason = v.booking.reason ?? null;
  const org = v.trip.organizer.brand;
  const kind = v.booking.cancelKind;
  if (kind === "departure") return { title: `${org} cancelled this departure`, reason, byOrganizer: true };
  if (kind === "late_review")
    return { title: "Closed after a late-payment review", reason: lateReviewClosedNote(v.payments), byOrganizer: false, label: "Lakbay's reason" };
  if (kind === "overdue") return { title: "Cancelled for an overdue balance", reason, byOrganizer: true };
  if (kind === "full") return { title: "The trip filled up", reason, byOrganizer: false, label: "What happened" };
  if (kind === "dates")
    return {
      title: "This booking was cancelled",
      reason:
        v.refunds.some((r) => r.status !== "rejected")
          ? "You cancelled after the trip dates changed. A full refund was approved."
          : v.paid > 0
            ? "You cancelled after the trip dates changed. Your booking's terms give no refund."
            : "You cancelled after the trip dates changed. Nothing was paid, so there is nothing to refund.",
      byOrganizer: false,
      label: "What happened",
    };
  if (gaveUpSeat(v)) return { title: "You gave up your seat", reason, byOrganizer: false, label: "Your reason" };
  const recorded = v.refunds.find((r) => r.status === "recorded");
  if (recorded)
    return recorded.origin === "admin"
      ? { title: "Cancelled and refunded", reason: recorded.decisionNote ?? recorded.reason, byOrganizer: false, label: "Lakbay's reason" }
      : { title: "Cancelled and refunded", reason: recorded.reason, byOrganizer: false, label: "Refund reason" };
  const byOrganizer = [...v.booking.timeline].reverse().find((e) => e.kind === "cancelled")?.actor === "organizer";
  return { title: "This booking was cancelled", reason, byOrganizer };
}

/** After a cancellation with money paid: where the refund stands. */
function RefundOutcome({ v }: { v: BookingView }) {
  const r = v.refunds[v.refunds.length - 1];
  const org = v.trip.organizer.brand;
  if (gaveUpSeat(v))
    return (
      <p className="mt-2 text-ink-2">
        You paid <Money amount={v.paid} className="font-semibold text-ink" />. This booking&apos;s terms gave no refund, so it stays with {org}.{" "}
        {v.booking.seatsKept
          ? `Your ${v.booking.seats === 1 ? "seat stays" : "seats stay"} empty on the trip and ${v.booking.seats === 1 ? "is" : "are"} not sold to anyone else.`
          : `Your ${v.booking.seats === 1 ? "slot went" : "slots went"} back on sale.`}
      </p>
    );
  if (v.booking.cancelKind === "rebook" && v.booking.rebookedTo)
    return (
      <p className="mt-2 text-ink-2">
        You moved this booking to another date, and what you paid went with it.{" "}
        <Link href={`/bookings/${v.booking.rebookedTo}`} className="underline">See your new booking</Link>
      </p>
    );
  if (v.credit && !v.refunds.some(isOpenRefund))
    return (
      <p className="mt-2 text-ink-2">
        <Money amount={v.credit.total} className="font-semibold text-ink" /> became Lakbay credit for any trip, usable until {formatDate(v.credit.expiresOn)}.{" "}
        <Link href="/wallet" className="underline">See your Lakbay credit</Link>
      </p>
    );
  // Lakbay's reason is already in the card's quote above: not repeated here.
  const lateText = v.booking.cancelKind === "late_review" ? lateClosedWords(v.payments, v.refunds, v.paid, false) : null;
  if (!r && lateText) return <p className="mt-2 text-ink-2 [overflow-wrap:anywhere]">{lateText}</p>;
  if (!r) return v.paid > 0 ? <p className="mt-2 text-ink-2">Money already paid goes through the refund steps.</p> : null;
  const m = REFUND_STATUS[r.status];
  return (
    <div className="mt-3 rounded-md border border-line bg-card px-3.5 py-3">
      <p className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="text-ink-2">Refund </span>
          <Money amount={r.amount} className="text-lg font-semibold" />
          {r.amount < v.paid ? <span className="text-sm text-ink-3"> of {formatPeso(v.paid)} paid</span> : null}
        </span>
        {isOpenRefund(r) ? null : <RefundChip status={r.status} />}
      </p>
      <RefundSteps refund={r} className="mt-2" />
      <p className="mt-1 text-sm text-ink-2">
        {r.status === "recorded" && r.recordedAt ? (
          <>
            Recorded as sent on <span className="tabular">{formatDateTime(r.recordedAt)}</span>{r.reference ? <>, reference <span className="font-mono">{r.reference}</span></> : null}.
          </>
        ) : r.status === "approved" ? (
          v.booking.refundGcash
            ? `${refundSender(v.booking) === "organizer" ? org : "Lakbay"} sends it to ${v.booking.refundGcash}, then records it here.`
            : "Choose below how you want it."
        ) : (
          m.detail
        )}
      </p>
      <ClaimLinks r={r} />
      {r.decisionNote && r.origin !== "admin" && !v.booking.reason?.endsWith(r.decisionNote) ? <p className="mt-1 text-sm text-ink-2">{r.rejectedBy === "admin" ? "Lakbay" : "Organizer"}&apos;s note: {r.decisionNote}</p> : null}
    </div>
  );
}

export function BookingDetail({ id }: { id: string }) {
  const db = useDb();
  if (!db) return <BookingDetailSkeleton />;
  const v = bookingView(db, id);
  const user = currentUser(db);

  if (!v) {
    return (
      <>
        <BackLink />
        <EmptyState
          as="h1"
          icon="ticket"
          title="Booking not found"
          action={
            <ButtonLink href="/bookings" variant="primary">
              My bookings
            </ButtonLink>
          }
        >
          <p>The link may be wrong, or it was removed.</p>
        </EmptyState>
      </>
    );
  }
  if (!user) {
    return (
      <>
        <BackLink />
        <SignInGate title="Sign in to see this booking" icon="ticket">
          Bookings belong to the traveler who made the request. Sign in with that account and you come straight back here.
        </SignInGate>
      </>
    );
  }
  if (v.booking.travelerId !== user.id) {
    return (
      <>
        <BackLink />
        <EmptyState
          as="h1"
          icon="user"
          title="This booking belongs to another account"
          action={
            <ButtonLink href="/bookings" variant="secondary">
              My bookings
            </ButtonLink>
          }
        >
          <p>Only the traveler who made the request can see it here. Sign in as that traveler to view it.</p>
        </EmptyState>
      </>
    );
  }

  const { booking: b } = v;
  const now = nowOf(db);
  const openRefund = v.refunds.find(isOpenRefund);
  const lastRefund = v.refunds[v.refunds.length - 1];
  const refundable = b.status === "confirmed" && v.paid > 0;
  const inGroup = b.status === "confirmed" || b.status === "completed";
  const review = v.reviewed ? reviewOf(db, b.id) : null;
  // No refund is possible (non-refundable, or the window closed): the cancel page offers giving up the seat instead.
  const noRefund = refundable && !openRefund && bookingRefundEligibility(b, v.trip.c, now).kind !== "eligible";
  const noCredit = refundable && !openRefund && !noRefund && creditPreview(b, v.trip.c, v.payments, v.refunds, db.credits).credit <= 0;
  const canRelease = (noRefund || noCredit) && seatReleaseRefusal(db, { bookingId: b.id, travelerId: user.id }) === null;

  return (
    <>
      <BackLink />
      <BookingProgress journey={journeyOf(v, now)} />

      <div className="mt-4 space-y-4">
        {["awaiting_payment", "confirmed", "completed"].includes(b.status) ? (
          <div>
            <ButtonLink href={threadHref(dmChannel(b.packageId, user.id))} variant="secondary" aria-label={`Message the organizer, ${v.trip.organizer.brand}`}>
              <Icon name="chat" size={18} />
              Message the organizer
            </ButtonLink>
          </div>
        ) : null}
        {lastRefund && b.status !== "cancelled" ? (
          <section aria-label="Your refund">
            <RefundSteps refund={lastRefund} />
          </section>
        ) : null}
        {v.overdue ? (
          <Notice tone="danger" icon="alert" title="Your balance is overdue">
            <p>
              The balance of <Money amount={v.remaining} /> was due on{" "}
              <span className="tabular">{formatDate(b.balanceDueDate)}</span>. Pay it before then.
              {v.graceEndsAt ? (
                <>
                  {" "}
                  If it is still unpaid a week before departure, the booking is cancelled and your down payment is not refunded.
                </>
              ) : null}
            </p>
          </Notice>
        ) : null}
        {b.status === "confirmed" && !openRefund && lastRefund?.status === "rejected" ? (
          <Notice tone="danger" icon="refund" title={`${lastRefund.rejectedBy === "admin" ? "Lakbay" : v.trip.organizer.brand} declined your refund request`}>
            <p>
              {lastRefund.decisionNote ? <>Reason: {lastRefund.decisionNote}. </> : null}Your booking stays confirmed. If you disagree, an
              admin can review it.
            </p>
          </Notice>
        ) : null}
        {/* From 1024px the ticket takes one half and what to do now takes the other. */}
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <BookingHeader v={v} />
        <div className="min-w-0 space-y-4">
        {b.dateChange?.reason && !dateChangeOpen(v, now) && ["awaiting_payment", "confirmed"].includes(b.status) ? (
          <Notice tone="info" icon="calendar" title={`${v.trip.organizer.brand} rescheduled this trip`}>
            <p>Reason: {b.dateChange.reason}</p>
            <p>
              It was {formatDateRange(b.dateChange.oldStart, b.dateChange.oldEnd)}, now {formatDateRange(b.dateChange.newStart, b.dateChange.newEnd)}.
            </p>
          </Notice>
        ) : null}
        {b.ticket ? (
          <Notice tone="ok" icon="ticket" title={b.ticket.fileName === SELF_SENT_TICKET ? `Your organizer sent your ticket on ${formatDate(b.ticket.sentAt)}` : `Your ticket was emailed on ${formatDate(b.ticket.sentAt)}`}>
            <p>
              {b.ticket.fileName === SELF_SENT_TICKET
                ? `${v.trip.organizer.brand} sent your transport ticket outside Lakbay. Message them if you did not get it.`
                : `${v.trip.organizer.brand} sent your transport ticket to your email as an attachment. Check your spam folder if you can't find it.`}
            </p>
          </Notice>
        ) : null}
        <DateAnswer v={v} userId={user.id} now={now} />
        {v.organizerSuspended ? <SuspendedChoice v={v} userId={user.id} /> : null}
        {v.organizerSuspended || (dateChangeOpen(v, now) && v.nextAction.kind === "respond_dates") ? null : v.nextAction.kind === "ready" ? (
          <MeetUpCard v={v} now={now} chat={chatStatus(db, user.id, `group:${b.packageId}`)} />
        ) : (
          <NextActionCard v={v} review={review} />
        )}
        {/* Every booking with money owed back answers it here, whatever its status. */}
        {/* Once the traveler has given a GCash number (at cancel time) there is nothing left to choose here. */}
        {openRefund && !b.refundGcash ? (
          <section id="refund" aria-label="Get your money back" className="scroll-mt-4">
            <RefundChoice booking={b} refund={openRefund} />
          </section>
        ) : null}
        </div>
        </div>
        {b.status === "awaiting_payment" || b.status === "confirmed" ? <TripChecklist v={v} userId={user.id} showMeet={v.nextAction.kind !== "ready"} /> : null}
        <YourReports rows={travelerReports(db, b.id)} />
      </div>

      {/* From 1024px: money and its history on the left, people and actions on the right. */}
      <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-12">
        <div className="min-w-0 space-y-10">
          <Ledger v={v} />
          <section aria-labelledby="history">
            <h2 id="history" className="mb-4 text-xl font-bold">
              History
            </h2>
            <Timeline label="Booking history, oldest first" items={timelineItems(v)} />
          </section>
        </div>

        <div className="min-w-0 space-y-10">
          <section aria-labelledby="travelers">
            <h2 id="travelers" className="text-xl font-bold">
              Travelers
            </h2>
            <ol className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">
              {b.travelerNames.map((name, i) => (
                <li key={`${name}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon name="user" size={18} className="text-ink-3" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                  </span>
                  {i === 0 && name === user.name ? <span className="flex-none text-sm text-ink-3">Booked by you</span> : null}
                </li>
              ))}
            </ol>
            <SwapJoiner db={db} v={v} userId={user.id} />
          </section>
          <section aria-labelledby="manage">
              <h2 id="manage" className="text-xl font-bold">
                Manage
              </h2>
              <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">
                {["awaiting_payment", "confirmed", "completed"].includes(b.status) ? (
                  <ManageLink
                    href={threadHref(dmChannel(b.packageId, user.id))}
                    icon="chat"
                    label="Message the organizer"
                    hint={`Ask ${v.trip.organizer.brand} about this trip`}
                  />
                ) : null}
                {inGroup && v.nextAction.kind !== "ready" ? (
                  <ManageLink
                    href={`/bookings/${b.id}/group`}
                    icon="users"
                    label="Group page"
                    hint="Announcements, group chat and the day-by-day plan"
                  />
                ) : null}
                {v.canTravelerCancel && !v.organizerSuspended ? (
                  <ManageLink
                    href={`/bookings/${b.id}/cancel`}
                    icon="ban"
                    label="Cancel this booking"
                    hint={`Nothing is paid yet, so it cancels right away${b.seats > 1 ? `, for all ${b.seats} joiners` : ""}`}
                  />
                ) : null}
                {refundable && !v.organizerSuspended && !dateChangeOpen(v, now) && rebookRefusal(db, { bookingId: b.id, travelerId: user.id }, now) === null ? (
                  <ManageLink
                    href={`/bookings/${b.id}/rebook`}
                    icon="calendar"
                    label="Move to another date"
                    hint="Same trip, another departure. What you paid goes with you"
                  />
                ) : null}
                {refundable && !v.organizerSuspended && !dateChangeOpen(v, now) ? (
                  <ManageLink
                    href={`/bookings/${b.id}/cancel`}
                    icon={noRefund || noCredit ? "ban" : "refund"}
                    label={openRefund ? "Refund owed back" : canRelease ? "Can't go? Give up your seat" : noRefund || noCredit ? "Cancelling this booking" : "Cancel this booking"}
                    hint={
                      openRefund
                        ? "See where your request stands"
                        : canRelease
                          ? "No refund on this booking. Tell the organizer you won't make it"
                          : noRefund
                            ? "No refund on this booking. See why and what you can do"
                            : noCredit
                              ? "The processing fee covers all you paid, so there is no credit"
                              : "Get a refund or Lakbay credit, less the processing fee"
                    }
                  />
                ) : null}
                <li>
                  <ReportAction target={{ bookingId: b.id }} variant="row" />
                </li>
              </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function BackLink() {
  return (
    <Link href="/bookings" className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
      <Icon name="chevron-left" size={18} />
      My bookings
    </Link>
  );
}

function BookingHeader({ v }: { v: BookingView }) {
  const { booking: b, trip } = v;
  const { place, region } = splitDestination(trip.c.destination);
  return (
    <div className="ticket">
      <div className="ticket-stub flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 pb-5 pt-4 sm:px-6">
        <p className="min-w-0 font-display text-3xl font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-4xl">
          {place}
          {region ? <span className="mt-1 block font-sans text-base font-medium tracking-normal">{region}</span> : null}
        </p>
        <p className="font-mono text-sm font-semibold uppercase tabular">{formatDateRange(trip.c.startDate, trip.c.endDate)}</p>
      </div>
      <div className="perforation" aria-hidden="true" />
      <div className="px-5 pb-5 pt-4 sm:px-6">
        <h1 className="text-2xl font-bold leading-tight">
          <Link href={`/trips/${trip.pkg.id}`} className="no-underline hover:underline pointer-coarse:inline-block pointer-coarse:min-h-11">
            {trip.c.name}
          </Link>
        </h1>
        <p className="mt-1 text-sm text-ink-3">
          Booking <Mono className="text-ink-2">{b.id}</Mono> · {b.seats} {b.seats === 1 ? "joiner" : "joiners"} · {trip.organizer.brand}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-3 border-t border-line pt-4">
          <div>
            <dt className="mb-1 text-sm text-ink-3">Booking</dt>
            <dd>
              <StatusChip kind="booking" status={b.status} />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-sm text-ink-3">Payment</dt>
            <dd className="flex flex-wrap gap-1.5">
              <StatusChip kind="payment" status={b.paymentStatus} refund={v.openRefund} />
              {v.overdue ? (
                <Chip tone="danger" icon="alert">
                  Overdue
                </Chip>
              ) : null}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/** The organizer is suspended: waiting needs nothing, leaving brings back everything paid. */
function SuspendedChoice({ v, userId }: { v: BookingView; userId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  const org = v.trip.organizer.brand;
  const joiners = b.seats > 1 ? ` for all ${b.seats} joiners` : "";

  const leave = () => {
    try {
      repo.leaveSuspendedTrip({ bookingId: b.id, travelerId: userId });
      setConfirming(false);
    } catch (e) {
      setConfirming(false);
      setError(errorText(e));
    }
  };

  return (
    <section aria-labelledby="susp-h" className="rounded-lg border border-sun/40 bg-card p-5 shadow-lift sm:p-6">
      <h2 id="susp-h" className="text-xl font-bold leading-snug">
        {org} is suspended
      </h2>
      <p className="mt-1 text-ink-2">
        Your booking stays and Lakbay keeps your money. You can wait: if the suspension is lifted, the trip goes on and you will be told. You don&apos;t need to pay
        anything more while you wait.
      </p>
      <p className="mt-2 font-semibold text-ink">
        {v.paid > 0 ? "Or cancel now and get back everything you paid." : "Or cancel now. Nothing is paid yet."}
      </p>
      {error ? (
        <div role="alert" className="mt-3">
          <Notice tone="danger" icon="alert" title="Not cancelled">
            {error}
          </Notice>
        </div>
      ) : null}
      <Button variant="secondary" className="mt-4 max-sm:w-full" aria-haspopup="dialog" onClick={() => setConfirming(true)}>
        {v.paid > 0 ? "Cancel and get a full refund" : "Cancel my booking"}
      </Button>
      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Cancel this booking?" description={v.trip.c.name}>
        <p>
          Your booking is cancelled{joiners} and can&apos;t be brought back.
          {v.paid > 0 ? ` A full refund of ${formatPeso(v.paid)} is owed back to you.` : ""}
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button variant="danger" onClick={leave}>
            Yes, cancel my booking
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Keep waiting
          </Button>
        </div>
      </Sheet>
    </section>
  );
}


/**
 * The organizer moved the dates (admin approved). The traveler accepts (the one orange action)
 * or cancels with a full refund through a confirm sheet. After answering, a result notice takes
 * focus because the banner and its buttons are gone.
 */
function DateAnswer({ v, userId, now }: { v: BookingView; userId: string; now: Date }) {
  const [confirming, setConfirming] = useState(false);
  const [choice, setChoice] = useState<"refund" | "credit">("refund");
  const [gcash, setGcash] = useState(v.booking.refundGcash ?? "");
  const [numberError, setNumberError] = useState<string | null>(null);
  const [confirmingNumber, setConfirmingNumber] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ kind: "accepted" | "declined"; paid: number; refund: boolean } | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const b = v.booking;
  const dc = v.dateChange;
  const org = v.trip.organizer.brand;
  const open = dateChangeOpen(v, now) && dc;
  // What a decline approves: everything verified as paid, less refunds already recorded as sent.
  const recorded = v.refunds.filter((r) => r.status === "recorded").reduce((n, r) => n + r.amount, 0);
  const refundDue = Math.max(0, v.paid - recorded);
  // A refused answer (for example a late click after the change closed) keeps its message, open or not.
  const errorNotice = error ? (
    <div ref={errorRef} tabIndex={-1} role="alert" className="focus:outline-none">
      <Notice tone="danger" icon="alert" title="Your answer wasn't saved">
        {error}
      </Notice>
    </div>
  ) : null;

  if (!open) {
    if (done) {
      // After the commit the view holds the refund the decline approved, at its real amount.
      const approved = v.refunds.find(isOpenRefund);
      return (
        <div ref={doneRef} tabIndex={-1} className="scroll-mt-4 focus:outline-none">
          {done.kind === "accepted" ? (
            <Notice tone="ok" icon="check" title="You accepted the new dates">
              Your booking stays as it is, now for {formatDateRange(v.trip.c.startDate, v.trip.c.endDate)}. {org} has been told.
            </Notice>
          ) : (
            <Notice tone="ok" icon="check" title="Booking cancelled">
              {done.paid <= 0
                ? "Nothing was paid, so there is nothing to refund."
                : v.credit
                  ? `${formatPeso(v.credit.total)} is now Lakbay credit for any trip, usable until ${formatDate(v.credit.expiresOn)}.`
                  : done.refund
                  ? approved
                    ? v.booking.refundGcash
                      ? `A full refund of ${formatPeso(approved.amount)} will be sent to ${v.booking.refundGcash} within ${REFUND_DAYS} days.`
                      : `A full refund of ${formatPeso(approved.amount)} is owed back to you. Choose how you want it on this page.`
                    : "Everything you paid was already refunded, so there is nothing more to send back."
                  : "Nothing more to send back."}
            </Notice>
          )}
        </div>
      );
    }
    // The new dates started without an answer: say so, with no buttons. The booking stays on the new dates.
    if (dc && dateChangeLapsed(v, now))
      return (
        <div className="space-y-3">
          <Notice tone="info" icon="calendar" title="This date change closed">
            The new dates have started. This change closed without an answer, so your booking stays on {formatDateRange(dc.newStart, dc.newEnd)}. Message{" "}
            {org} about your booking.
          </Notice>
          {errorNotice}
        </div>
      );
    return errorNotice;
  }

  // Credit instead of cash is offered while Lakbay still holds the money.
  const offerFund = v.paid > 0 && !b.release;

  const answer = (accept: boolean) => {
    setError(null);
    const paid = v.paid;
    const refund = v.dateRefund;
    try {
      repo.respondToDateChange({
        bookingId: b.id,
        travelerId: userId,
        accept,
        ...(!accept && offerFund ? { choice } : {}),
        ...(!accept && wantsNumber ? { refundGcash: gcash } : {}),
      });
      setConfirming(false);
      setConfirmingNumber(false);
      setDone({ kind: accept ? "accepted" : "declined", paid, refund: refund && !(offerFund && choice === "credit") });
    } catch (err) {
      setConfirming(false);
      setConfirmingNumber(false);
      setError(errorText(err));
    }
  };

  // Cash is asked for its number here, in the same step as the cancel, so nothing is left to choose afterwards.
  const takesCash = !(offerFund && choice === "credit");
  const wantsNumber = takesCash && refundDue > 0;
  const cancelNow = () => {
    if (!wantsNumber) return answer(false);
    if (!gcashNumber(gcash)) {
      setNumberError(PHONE_ERROR);
      return;
    }
    setNumberError(null);
    setConfirmingNumber(true);
  };

  const waitingReceipt = v.payments.some((p) => p.status === "submitted");
  const joiners = b.seats > 1 ? ` for all ${b.seats} joiners` : "";
  const refunding = v.paid > 0 && v.dateRefund;
  const cancelLabel = refunding ? "Cancel and get a full refund" : "Cancel my booking";

  return (
    <section aria-labelledby="dates-h" className="rounded-lg border border-sun/40 bg-card p-5 shadow-lift sm:p-6">
      <div className="sm:flex sm:items-start sm:gap-4">
        <span className="mb-3 grid size-10 flex-none place-items-center rounded-full bg-sun-wash text-sun-ink sm:mb-0">
          <Icon name="calendar" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="dates-h" className="text-xl font-bold leading-snug sm:text-2xl">
            The trip dates changed
          </h2>
          <p className="mt-1 text-ink-2">
            {dc.reason ? <>{org} moved this trip: {dc.reason}. </> : <>{org} moved this trip and an admin approved it. </>}Accept the new dates to keep your booking, or cancel it.
          </p>
          <p className="mt-2 text-ink-2">If no response is submitted before the deadline, your slot will automatically remain confirmed for the new schedule.</p>
          {b.release && v.paid > 0 ? (
            <p className="mt-2 text-ink-2">Lakbay credit is not offered on this booking because the money was already sent to {org}. A refund would come from {org}.</p>
          ) : null}
          <p className="mt-2 font-semibold text-ink">
            {refunding ? (offerFund ? "Cancelling gets you back everything you paid, as cash or Lakbay credit." : "Cancelling gets you back everything you paid.") : "Nothing is paid yet, so there is nothing to refund."}
          </p>
          <dl className="mt-4 grid gap-3 rounded-md border border-line bg-paper p-3.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-3">Was</dt>
              <dd className="font-mono text-ink-2 tabular">{formatDateRange(dc.oldStart, dc.oldEnd)}</dd>
            </div>
            <Icon name="arrow-right" size={18} className="hidden text-ink-3 sm:block" />
            <div className="border-t border-dashed border-line-2 pt-3 sm:border-0 sm:pt-0">
              <dt className="text-xs font-semibold uppercase tracking-wide text-harbor-ink">New dates</dt>
              <dd className="font-mono font-semibold text-ink tabular">{formatDateRange(dc.newStart, dc.newEnd)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-ink-3">Payments{refunding ? " and cancelling" : ""} pause until you answer.</p>
          {errorNotice ? <div className="mt-4">{errorNotice}</div> : null}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button variant="primary" onClick={() => answer(true)}>
              <Icon name="check" size={18} />
              Accept the new dates
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              {cancelLabel}
            </Button>
          </div>
        </div>
      </div>

      <Sheet open={confirming} onClose={() => setConfirming(false)} title={refunding ? "Cancel and get a full refund?" : "Cancel your booking?"} description={`${v.trip.c.name} · booking ${b.id}`}>
        <div className="space-y-3">
          <p>
            {`Your booking is cancelled${joiners}, and the held slots are released.`}
          </p>
          {offerFund ? (
            <fieldset className="space-y-2">
              <legend className="font-semibold">{dc.cause === "calamity" ? "The trip was moved because of weather or a calamity, not the organizer's fault." : dc.cause === "minimum" ? "The trip was moved because too few joiners had paid." : "The trip dates were moved."} What should happen to your money?</legend>
              {(["refund", "credit"] as const).map((c) => (
                <label key={c} className="flex min-h-11 cursor-pointer items-start gap-3">
                  <input type="radio" name="decline-choice" className="mt-1 size-[1.125rem] flex-none" checked={choice === c} onChange={() => setChoice(c)} />
                  <span>{c === "refund" ? "Cash to my GCash, with no fee" : "Lakbay credit for any trip, valid 365 days, with no fee"}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {offerFund && choice === "credit" ? (
            <p>
              <Money amount={refundDue} className="font-semibold" /> becomes Lakbay credit at once. Nothing is sent back to you.
            </p>
          ) : refundDue > 0 ? (
            <p>
              A full refund of <Money amount={refundDue} className="font-semibold" /> is owed back to you: everything verified as paid
              {refundDue < v.paid ? ", less refunds already sent" : ""}.
            </p>
          ) : v.paid > 0 ? (
            <p>Everything you paid was already refunded, so there is nothing more to send back.</p>
          ) : (
            <p>Nothing has been paid yet, so there is nothing to refund.</p>
          )}
          {waitingReceipt ? (
            <p className="text-sm text-ink-2">
              A receipt still being checked is not counted and is closed. If you sent that money, message {org} about it.
            </p>
          ) : null}
          {wantsNumber ? (
            <Field label="Your GCash number for the refund" hint="Cash is sent to this number. You can correct it until it is sent." error={numberError ?? undefined}>
              {(ids) => (
                <Input {...ids} type="tel" placeholder="+63 917 123 4567" inputMode="tel" autoComplete="off" maxLength={20} value={gcash} onChange={(e) => setGcash(e.target.value)} className="font-mono tabular" />
              )}
            </Field>
          ) : null}
          <p className="text-sm text-ink-3">This can&apos;t be undone.</p>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Keep my booking
          </Button>
          <Button variant="danger" onClick={cancelNow}>
            {cancelLabel}
          </Button>
        </div>
      </Sheet>
      <ConfirmNumberDialog open={confirmingNumber} number={gcashNumber(gcash) ?? ""} onYes={() => answer(false)} onChange={() => setConfirmingNumber(false)} />
    </section>
  );
}

/** A confirmed, fully paid booking: when and where to meet, and the group chat, in place of a "you're set" note. */
function MeetUpCard({ v, now, chat }: { v: BookingView; now: Date; chat: { unread: number; total: number } }) {
  const c = v.trip.c;
  const days = daysUntil(c.startDate, now);
  const leaves = leavesLabel(days);
  return (
    <section aria-labelledby="meetup-h" className="rounded-lg border border-line bg-card p-5 shadow-paper sm:p-6">
      <h2 id="meetup-h" className="text-xl font-bold leading-snug sm:text-2xl">
        {leaves}
      </h2>
      <p className="mt-2 flex items-start gap-2 text-ink">
        <Icon name="pin" size={18} className="mt-1 flex-none text-harbor" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          Meet at {c.meetingPoint}
          {c.callTime ? (
            <span className="block text-ink-2">
              Call time {formatTime(c.callTime)} on {formatDate(c.startDate, { month: "short", day: "numeric" })}
            </span>
          ) : null}
        </span>
      </p>
      <div className="mt-4">
        <ButtonLink href={`/bookings/${v.booking.id}/group`} variant="secondary" className="max-sm:w-full">
          Open the group page
          <ChatBadge unread={chat.unread} total={chat.total} />
          <Icon name="arrow-right" size={18} />
        </ButtonLink>
      </div>
    </section>
  );
}

function NextActionCard({ v, review }: { v: BookingView; review: Review | null }) {
  const a = v.nextAction;
  const b = v.booking;
  const terminal = b.status === "declined" || b.status === "expired" || b.status === "cancelled";
  const story = cancelStory(v);
  const title = terminal
    ? b.status === "declined"
      ? `${v.trip.organizer.brand} declined your request`
      : b.status === "expired"
        ? "Your booking expired"
        : story.title
    : a.kind === "review" || a.kind === "reviewed"
      ? "Trip completed"
      : a.label;
  const detail =
    a.kind === "ready"
      ? `Confirmed and fully paid. ${a.detail}`
      : a.kind === "review"
        ? `Thanks for travelling with ${v.trip.organizer.brand}. ${a.detail}`
        : a.kind === "reviewed"
          ? `Thanks for travelling with ${v.trip.organizer.brand}, and for your review.`
          : a.detail;
  const yours = a.waitingOn === "traveler";
  const waiting = a.waitingOn === "organizer" || a.waitingOn === "lakbay";
  const rejected = [...v.payments].reverse().find((p) => p.status === "rejected");
  const icon: IconName = terminal ? "info" : waiting ? "clock" : yours ? "arrow-right" : "check";
  // A closed booking's refund is shown in the card itself; its cancel page has nothing to do.
  // The refund choice sits right below this card, so there is no button to it.
  const href = a.kind === "refund_pending" ? undefined : a.href;
  const cta = href ? (CTA[a.kind] ?? a.label) : null;

  return (
    <section
      aria-labelledby="next-step"
      className={cx(
        "rounded-lg border p-5 sm:p-6",
        yours && "border-sun/40 bg-card shadow-lift",
        waiting && "border-harbor/20 bg-harbor-wash",
        !yours && !waiting && "border-line bg-card shadow-paper",
      )}
    >
      <div className="sm:flex sm:items-start sm:gap-4">
        <span
          className={cx(
            "mb-3 grid size-10 flex-none place-items-center rounded-full sm:mb-0",
            yours ? "bg-sun-wash text-sun-ink" : waiting ? "bg-card text-harbor" : "bg-paper-2 text-ink-2",
          )}
        >
          <Icon name={icon} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="next-step" className="text-xl font-bold leading-snug sm:text-2xl">
            {title}
          </h2>
          {terminal ? (
            <>
              {b.status === "expired" ? (
                <p className="mt-1 text-ink-2">{expiredWhy(v)}</p>
              ) : story.reason ? (
                <blockquote className="mt-3 rounded-md border border-line bg-paper px-3.5 py-2.5">
                  <p className="text-sm font-semibold text-ink-3">{story.label ?? (b.status === "declined" || story.byOrganizer ? "Organizer's reason" : "Reason")}</p>
                  <p className="text-ink [overflow-wrap:anywhere]">{story.reason}</p>
                </blockquote>
              ) : (
                <p className="mt-1 text-ink-2">No reason was given.</p>
              )}
              {b.status === "declined" ? <p className="mt-2 text-ink-2">Nothing was charged, and the held slots were released.</p> : null}
              {b.status === "cancelled" ? <RefundOutcome v={v} /> : null}
              {v.payments.some((p) => p.status === "rejected" && p.method === "gcash") ? (
                <p className="mt-2 text-ink-2">Did you send the money? Report a problem with this booking. If Lakbay received it, all of it goes back to you.</p>
              ) : null}
            </>
          ) : detail ? (
            <p className="mt-1 text-ink-2">{detail}</p>
          ) : null}

          {a.kind === "reupload" && rejected?.rejectReason ? (
            <blockquote className="mt-3 rounded-md border border-danger/25 bg-danger-wash px-3.5 py-2.5 text-danger">
              <p className="text-sm font-semibold">Lakbay&apos;s reason</p>
              <p className="text-ink">{rejected.rejectReason}</p>
            </blockquote>
          ) : null}

          {(a.kind === "pay" || a.kind === "reupload" || a.kind === "pay_balance") && v.nextRequired ? (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
              <span className="text-ink-2">{KIND_LABEL[v.nextRequired.kind]} to send:</span>
              <Money amount={v.nextRequired.amount} className="text-xl font-semibold" />
              <span className="text-sm text-ink-3">with a GCash QR code, confirmed automatically</span>
            </p>
          ) : null}

          {a.deadline ? (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2 text-ink">
              <span className="text-sm text-ink-3">
                {a.kind === "pay_balance" ? "Balance due:" : "Pay within:"}
              </span>
              <Countdown to={a.deadline} />
            </p>
          ) : null}

          {a.kind === "reviewed" && review ? <ReviewQuote review={review} label="Your review" className="mt-3" /> : null}

          {cta && href ? (
            <div className="mt-4">
              <ButtonLink href={href} variant={yours ? "primary" : "secondary"} className="max-w-full whitespace-normal max-sm:w-full">
                {cta}
                <Icon name="arrow-right" size={18} />
              </ButtonLink>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/**
 * Where reports about this booking stand, so the outcome lives on the booking and not only in a
 * notification. The traveler's own reports show in full; one the organizer filed shows only once
 * resolved, and then only the admin's outcome (`travelerReports`). The "report resolved"
 * notification links to #report; the data loads after the first paint, so the browser's own jump
 * to the hash misses it and this scrolls once.
 */
function YourReports({ rows }: { rows: TravelerReportRow[] }) {
  const ref = useRef<HTMLElement>(null);
  const has = rows.length > 0;
  useEffect(() => {
    if (has && window.location.hash === "#report") ref.current?.scrollIntoView({ block: "start" });
  }, [has]);
  if (!has) return null;
  const allMine = rows.every((r) => r.own);
  return (
    <section ref={ref} id="report" aria-labelledby="report-h" className="scroll-mt-6">
      <h2 id="report-h" className="mb-3 text-xl font-bold">
        {allMine ? (rows.length === 1 ? "Your report" : "Your reports") : "Reports on this booking"}
      </h2>
      <ul className="space-y-3">
        {rows.map((row) => {
          if (!row.own)
            return (
              <li key={row.id} className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Chip tone="ok" icon="check">
                    Resolved
                  </Chip>
                  <p className="text-sm text-ink-3">Filed by the organizer</p>
                </div>
                <ReportPart label="Admin's resolution" at={row.resolvedAt}>
                  {row.resolution}
                </ReportPart>
              </li>
            );
          const r = row.report;
          return (
            <li key={r.id} className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {r.status === "resolved" ? (
                  <Chip tone="ok" icon="check">
                    Resolved
                  </Chip>
                ) : (
                  <Chip tone="info" icon="clock">
                    Open
                  </Chip>
                )}
                <p className="text-sm text-ink-3">
                  Sent{" "}
                  <time dateTime={r.createdAt} className="font-mono tabular">
                    {formatDateTime(r.createdAt)}
                  </time>
                </p>
              </div>
              <ReportPart label="Your reason">{r.reason}</ReportPart>
              {r.organizerReply ? (
                <ReportPart label="Organizer replied" at={r.organizerRepliedAt}>
                  {r.organizerReply}
                </ReportPart>
              ) : null}
              {r.status === "resolved" ? (
                r.resolution ? (
                  <ReportPart label="Admin's resolution" at={r.resolvedAt}>
                    {r.resolution}
                  </ReportPart>
                ) : null
              ) : (
                <p className="mt-3 flex items-start gap-2 text-sm text-ink-2">
                  <Icon name="info" size={16} className="mt-0.5 flex-none text-harbor" />
                  <span>An admin will read this. You will get a notification when it is resolved.</span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ReportPart({ label, at, children }: { label: string; at?: string; children: ReactNode }) {
  return (
    <div className="mt-3 border-l-2 border-line-2 pl-3">
      <p className="text-sm font-semibold text-ink-3">
        {label}
        {at ? (
          <span className="font-normal">
            {" "}
            ·{" "}
            <time dateTime={at} className="font-mono tabular">
              {formatDateTime(at)}
            </time>
          </span>
        ) : null}
      </p>
      <p className="mt-0.5 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{children}</p>
    </div>
  );
}

function timelineItems(v: BookingView): TimelineItem[] {
  return v.booking.timeline.map((e, i) => {
    const meta = EVENT[e.kind];
    // The traveler gave up a paid seat: say so, rather than a plain "cancelled" that hides the money.
    const released = e.kind === "cancelled" && e.actor === "traveler" && gaveUpSeat(v);
    const note = e.kind === "expired" && !e.note ? expiredWhy(v) : eventNote(e);
    return {
      id: `${e.kind}-${i}`,
      title: released ? "Seat given up (no refund)" : meta.title,
      at: e.at,
      by: actorLabel(e.actor, v),
      note,
      tone: meta.tone,
      icon: meta.icon,
    };
  });
}

function Ledger({ v }: { v: BookingView }) {
  const b = v.booking;
  const split = b.plan === "down_plus_balance";
  const credit = creditUsed(v.payments, b.id);
  // A booking the decision closed already says the decision and Lakbay's reason in its card above: not a third time here.
  const lateWords = b.cancelKind === "late_review" ? null : lateReviewWords(v.payments, b.status === "awaiting_payment");
  return (
    <section aria-labelledby="ledger">
      <h2 id="ledger" className="text-xl font-bold">
        Payments
      </h2>
      <Card as="div" className="mt-3">
        <dl className="space-y-2 text-[0.9375rem]">
          <LedgerRow term="Plan">{split ? "Down payment, then balance" : "Pay in full"}</LedgerRow>
          <LedgerRow term={b.seatPrices ? `Total (${b.seatPrices.map((p) => new Intl.NumberFormat("en-PH").format(p)).join(" + ")})` : `Total (${b.seats} × ${new Intl.NumberFormat("en-PH").format(b.pricePerSeat)})`}>
            <Money amount={v.total} />
          </LedgerRow>
          {split ? (
            <>
              <LedgerRow term="Down payment">
                <Money amount={v.down} />
              </LedgerRow>
              {v.remaining > 0 ? (
                <LedgerRow term={`Balance, due ${formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}`}>
                  <Money amount={v.balance} />
                </LedgerRow>
              ) : null}
            </>
          ) : null}
          {credit > 0 ? (
            <LedgerRow term="Lakbay credit used" className="border-t border-line pt-2">
              −<Money amount={credit} />
            </LedgerRow>
          ) : null}
          <LedgerRow term="Paid and verified" className={credit > 0 ? undefined : "border-t border-line pt-2"}>
            <Money amount={v.paid} />
          </LedgerRow>
          {v.seatGivenUp ? (
            <LedgerRow term="Remaining">Not due: booking cancelled</LedgerRow>
          ) : (
            <LedgerRow term="Remaining" strong>
              <Money amount={v.remaining} className={v.overdue ? "text-danger" : undefined} />
            </LedgerRow>
          )}
        </dl>

        {lateWords ? (
          <Notice tone={lateWords.state === "waiting" ? "warn" : "info"} icon={lateWords.state === "waiting" ? "clock" : "refund"} title={lateWords.title} className="mt-4">
            <p className="[overflow-wrap:anywhere]">{lateWords.text}</p>
          </Notice>
        ) : null}

        <h3 className="mt-5 border-t border-line pt-4 text-base font-semibold">Receipts</h3>
        {v.payments.length === 0 ? (
          <p className="mt-1 text-sm text-ink-3">No receipts uploaded yet.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {v.payments.map((p) => (
              <li key={p.id} className="rounded-md border border-line bg-paper px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{p.method === "fund" ? methodLabel(p) : KIND_LABEL[p.kind]}</span>
                  <StatusChip kind="receipt" status={p.status} />
                </div>
                <p className="mt-1 text-sm text-ink-2">
                  <Money amount={p.amount} className="font-semibold text-ink" /> ·{" "}
                  {p.method === "fund" ? "used" : `${methodLabel(p)} · uploaded`} <span className="tabular">{formatDateTime(p.submittedAt)}</span>
                </p>
                {p.status === "rejected" && p.rejectReason ? (
                  <p className="mt-1.5 text-sm text-danger">Rejected: {p.rejectReason}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {v.refunds.length > 0 ? (
          <>
            <h3 className="mt-5 border-t border-line pt-4 text-base font-semibold">Refunds</h3>
            <ul className="mt-2 space-y-3">
              {v.refunds.map((r) => (
                <li key={r.id} className="rounded-md border border-line bg-paper px-3.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Money amount={r.amount} className="font-semibold" />
                    <RefundChip status={r.status} />
                  </div>
                  <p className="mt-1 text-sm text-ink-2">
                    {refundOriginWords(r).opened} <span className="tabular">{formatDateTime(r.requestedAt)}</span>
                    {r.origin === "admin" ? null : (
                      <>
                        {" "}· {refundOriginWords(r).reasonPrefix}
                        {r.reason}
                      </>
                    )}
                  </p>
                  {r.decisionNote && r.origin !== "admin" ? <p className="mt-1 text-sm text-ink-2">{r.rejectedBy === "admin" ? "Lakbay" : "Organizer"}&apos;s note: {r.decisionNote}</p> : null}
                  {r.status === "recorded" && r.recordedAt ? (
                    <p className="mt-1 text-sm text-ink-2">
                      Recorded as sent <span className="tabular">{formatDateTime(r.recordedAt)}</span>
                    </p>
                  ) : null}
                  <ClaimLinks r={r} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Card>
    </section>
  );
}

function LedgerRow({
  term,
  children,
  strong,
  className,
}: {
  term: string;
  children: ReactNode;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", className)}>
      <dt className={strong ? "font-semibold" : "text-ink-2"}>{term}</dt>
      <dd className={cx("text-right", strong && "text-lg font-semibold")}>{children}</dd>
    </div>
  );
}

function ManageLink({ href, icon, label, hint }: { href: string; icon: IconName; label: string; hint: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 no-underline hover:bg-paper">
        <Icon name={icon} size={20} className="text-harbor" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{label}</span>
          <span className="block text-sm text-ink-3">{hint}</span>
        </span>
        <Icon name="chevron-right" size={18} className="text-ink-3" />
      </Link>
    </li>
  );
}

export function BookingDetailSkeleton() {
  return (
    <Loading label="Loading booking">
      <Skeleton className="mb-4 h-6 w-32" />
      <div className="ticket">
        <div className="ticket-stub px-5 pb-5 pt-4">
          <Skeleton className="h-9 w-1/2" />
        </div>
        <div className="perforation" />
        <div className="space-y-3 p-5">
          <Skeleton className="h-7 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <div className="flex gap-6 pt-2">
            <Skeleton className="h-10 w-28" />
            <Skeleton className="h-10 w-36" />
          </div>
        </div>
      </div>
      <Skeleton className="mt-6 h-40 rounded-lg" />
    </Loading>
  );
}

/** PayMongo's pages for taking a QR refund back. Only the traveler's own booking page shows them. */
function ClaimLinks({ r }: { r: Refund }) {
  if (!r.claimLinks?.length) return null;
  return (
    <div className="mt-2 space-y-1">
      {r.claimLinks.map((url, i) => (
        <p key={url}>
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-harbor underline underline-offset-2">
            Claim your refund{r.claimLinks!.length > 1 ? ` (${i + 1} of ${r.claimLinks!.length})` : ""}
          </a>
        </p>
      ))}
      <p className="text-sm text-ink-3">PayMongo opens in a new tab. The page works for 3 days.</p>
    </div>
  );
}
