"use client";

import { useLayoutEffect, useState } from "react";
import { currentUser, nowOf, useDb, type BookingView, type Payment } from "@/lib/db/repo";
import { formatDate, formatDateTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/countdown";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";
import { methodLabel } from "./booking-labels";
import { lateClosedWords } from "./late-review-words";
import { QrPay } from "./qr-pay";
import { dateChangeOpen, gaveUpSeat } from "./booking-progress";

const KIND: Record<Payment["kind"], string> = { full: "Full payment", down: "Down payment", balance: "Balance" };
const HELD = "Lakbay holds your payment and releases it to the organizer later.";

export function PayView({ id }: { id: string }) {
  const db = useDb();
  // The last QR code seen waiting here, so we can say so when it is paid.
  const [watched, setWatched] = useState<string>();
  const waitingQr = db?.bookings.find((x) => x.id === id)?.qr?.intentId;
  if (waitingQr && waitingQr !== watched) setWatched(waitingQr);
  // Next keeps this page's state after you leave it, so forget the payment then: coming back to pay the balance
  // must show the pay form, not the last "Payment received".
  useLayoutEffect(() => () => setWatched(undefined), []);

  if (!db) return <FrameSkeleton label="Loading payment" />;
  const r = ownedBooking(db, id);
  if ("blocked" in r) return r.blocked;
  const { v } = r;
  const b = v.booking;
  const back = `/bookings/${b.id}`;
  const waiting = v.payments.find((p) => p.status === "submitted");

  if (dateChangeOpen(v, nowOf(db))) {
    return (
      <Gate back={back} backLabel="Booking details" icon="calendar" title="Answer the date change first" action={<ButtonLink href={back} variant="primary">Answer the date change</ButtonLink>}>
        {v.trip.organizer.brand} moved this trip. Payments pause until you accept the new dates or cancel on the booking page.
      </Gate>
    );
  }

  if (["declined", "expired", "cancelled"].includes(b.status)) {
    const word = b.status === "declined" ? "declined" : b.status === "expired" ? "expired" : "cancelled";
    return (
      <Gate back={back} backLabel="Booking details" icon="ban" title={`This booking is ${word}`} action={<ButtonLink href="/trips" variant="primary">Find another trip</ButtonLink>}>
        There is nothing to pay on it.
        {gaveUpSeat(v)
          ? ` ${b.cancelKind === "dates" ? "You cancelled after the date change" : "You gave up your seat"}. What you paid stays with ${v.trip.organizer.brand} under this booking's terms, and nothing more is owed.`
          : b.cancelKind === "full"
            ? waiting
              ? " The trip filled up before your payment, so the booking was closed. Lakbay is checking your receipt and refunds all of it once it is verified."
              : ` The trip filled up before your payment arrived, so the booking was closed.${v.paid > 0 ? " All of what you paid is owed back to you." : ""}`
          : b.cancelKind === "late_review" && lateClosedWords(v.payments, v.refunds, v.paid)
            ? ` ${lateClosedWords(v.payments, v.refunds, v.paid)}`
            : v.paid > 0
            ? " Money already paid goes through the refund steps."
            : ""}
      </Gate>
    );
  }
  if (b.status === "completed") {
    return (
      <Gate back={back} backLabel="Booking details" icon="flag" title="This trip is over" action={<ButtonLink href={back} variant="secondary">Booking details</ButtonLink>}>
        There is nothing left to pay.
      </Gate>
    );
  }

  const qrPaid = watched ? v.payments.find((p) => p.intentId === watched && p.status === "verified") : undefined;
  // Not while Lakbay is reviewing a payment verified after departure: that is not "confirmed" yet.
  if (qrPaid && !v.lateReviewWaiting && ["confirmed", "awaiting_payment"].includes(b.status)) {
    return (
      <>
        <BookingPageHead v={v} title="Payment received" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            <div role="status">
              <Notice tone="ok" icon="check" title={`${KIND[qrPaid.kind]} paid`}>
                PayMongo confirmed your <Money amount={qrPaid.amount} /> {methodLabel(qrPaid) === "GCash" ? "GCash" : "QR"} payment, so nobody needs to check it. Your booking is confirmed.
              </Notice>
            </div>
            <ButtonLink href={back} variant="primary">
              Booking details
            </ButtonLink>
          </div>
          <LedgerCard v={v} />
        </div>
      </>
    );
  }

  if (waiting) {
    return (
      <>
        <BookingPageHead v={v} title="Receipt is being checked" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            <SubmittedReceipt p={waiting} />
            <ButtonLink href={back} variant="secondary">
              Back to booking details
            </ButtonLink>
          </div>
          <LedgerCard v={v} />
        </div>
        <p className="mt-8 max-w-[65ch] text-sm text-ink-3">{HELD}</p>
      </>
    );
  }

  // Money checked after departure waits for Lakbay's decision: nothing more is taken until it is made.
  if (v.lateReviewWaiting) {
    return (
      <Gate back={back} backLabel="Booking details" icon="clock" title="Lakbay is reviewing a payment" action={<ButtonLink href={back} variant="secondary">Booking details</ButtonLink>}>
        Your payment was checked after the trip started, so Lakbay is deciding it under the agency&apos;s refund policy. There is nothing to pay meanwhile.
        {b.status === "awaiting_payment" ? " The booking was not fully paid, so it closes once Lakbay decides." : ""} No refund is promised.
      </Gate>
    );
  }

  if (!v.nextRequired) {
    return (
      <>
        <BookingPageHead v={v} title="Fully paid" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            <Notice tone="ok" icon="check" title="Nothing left to pay">
              Lakbay has verified every payment on this booking.
            </Notice>
            <ButtonLink href={back} variant="secondary">
              Back to booking details
            </ButtonLink>
          </div>
          <LedgerCard v={v} />
        </div>
      </>
    );
  }

  return <PayForm v={v} full={v.seatRoom} />;
}

function SubmittedReceipt({ p }: { p: Payment }) {
  return (
    <section aria-labelledby="sub-h" className="rounded-lg border border-harbor/25 bg-harbor-wash p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sub-h" className="text-lg font-bold text-harbor-ink">
          {KIND[p.kind]}: <Money amount={p.amount} />
        </h2>
        <StatusChip kind="receipt" status="submitted" />
      </div>
      <p className="mt-1 text-sm text-ink-2">
        {methodLabel(p)} · uploaded <span className="tabular">{formatDateTime(p.submittedAt)}</span>. Lakbay checks it against what it
        received. You can&apos;t change it while it&apos;s being checked.
      </p>
      <div className="mt-3 flex items-center gap-3 rounded-md border border-line bg-card p-3">
        {p.receiptData?.startsWith("data:image") ? (
          // eslint-disable-next-line @next/next/no-img-element -- local data URL
          <img src={p.receiptData} alt="Your uploaded receipt" width={64} height={80} className="h-20 w-16 flex-none rounded-sm border border-line object-cover" />
        ) : (
          <span className="grid h-20 w-16 flex-none place-items-center rounded-sm border border-line bg-paper-2 text-ink-2">
            <Icon name={/\.pdf$/i.test(p.receiptName) ? "file" : "image"} size={26} />
          </span>
        )}
        <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{p.receiptName}</p>
      </div>
    </section>
  );
}

/** `full`: the trip no longer has room for this booking (free seats left). Nothing is asked for then. */
function PayForm({ v, full }: { v: BookingView; full: number | null }) {
  const db = useDb();
  const b = v.booking;
  const next = v.nextRequired!;
  const user = db ? currentUser(db) : null;
  const title = full !== null ? (full === 0 ? "This trip is full" : `Only ${full} slot${full === 1 ? "" : "s"} left`) : next.kind === "balance" ? "Pay your balance" : "Pay for your trip";

  return (
    <>
      <BookingPageHead v={v} title={title} />

      <div className="mt-4 space-y-3">
        {full !== null ? (
          <Notice tone="danger" icon="ban" title="Don't send any money">
            <p>
              Other joiners paid first, and this trip no longer has room for your {b.seats} {b.seats === 1 ? "joiner" : "joiners"}, so this booking can&apos;t be paid.
              It expires by itself, or you can cancel it on the booking page.
            </p>
          </Notice>
        ) : null}
        {full === null && b.status === "awaiting_payment" && v.holdDeadline ? (
          <Notice tone="warn" icon="hourglass" title="Pay to take your seats">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span>Pay within</span>
              <Countdown to={v.holdDeadline} className="text-ink" />
            </p>
            <p className="mt-0.5">
              Your seats are taken once your payment is in. Until then, other joiners who pay first can fill the trip, and then this booking can&apos;t be
              paid. If no payment arrives in time, the booking expires.
            </p>
          </Notice>
        ) : null}
        {v.overdue ? (
          <Notice tone="danger" icon="alert" title="Your balance is overdue">
            It was due on <span className="tabular">{formatDate(b.balanceDueDate)}</span>.{" "}
            {v.graceEndsAt ? (
              <>
                If it is still unpaid a week before departure, the booking is cancelled and your down payment is not refunded. Pay now to keep your seat.
              </>
            ) : null}
          </Notice>
        ) : next.kind === "balance" ? (
          <Notice tone="info" icon="calendar" title={`Balance due ${formatDate(b.balanceDueDate)}`}>
            Your booking is confirmed. Pay the rest before the due date.
          </Notice>
        ) : null}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
        <div className="space-y-6">
          {full === null && user ? <QrPay v={v} travelerId={user.id} /> : null}
          <p className="flex gap-2 text-sm text-ink-2">
            <Icon name="shield" size={18} className="mt-px text-harbor" />
            {HELD}
          </p>
        </div>
        <LedgerCard v={v} />
      </div>
    </>
  );
}
