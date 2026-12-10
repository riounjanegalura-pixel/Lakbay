"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { RuleError, bookingTerms, feePercent, isOpenRefund, refundAfterFee, currentUser, nowOf, bookingRefundEligibility, repo, seatReleaseRefusal, useDb, type BookingView } from "@/lib/db/repo";
import { formatDate, formatDateTime, formatRefundWindow } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";
import { REFUND_STATUS, RefundChip } from "./refund-chip";
import { RefundSteps } from "./refund-steps";
import { dateChangeOpen } from "./booking-progress";
import { refundPageWords } from "./late-review-words";

/**
 * One address for "I can't go": a plain cancel while nothing is paid, a refund
 * request once money is verified, or the reason neither is possible now.
 * Destructive buttons are outlined red, never orange.
 */
export function CancelView({ id }: { id: string }) {
  const db = useDb();
  if (!db) return <FrameSkeleton label="Loading booking" />;
  const r = ownedBooking(db, id);
  if ("blocked" in r) return r.blocked;
  const { v } = r;
  const b = v.booking;
  const back = `/bookings/${b.id}`;

  if (v.canTravelerCancel) return <CancelForm v={v} />;

  // Refund requests pause while a date change waits; the traveler answers it on the booking page.
  if (dateChangeOpen(v, nowOf(db)))
    return (
      <Gate back={back} backLabel="Booking details" icon="calendar" title="The trip dates changed" action={<ButtonLink href={back} variant="primary">Answer the date change</ButtonLink>}>
        {v.trip.organizer.brand} moved this trip. On the booking page you can accept the new dates, or cancel your booking{v.dateRefund && v.paid > 0 ? " and get a full refund of what you paid" : ""}.
      </Gate>
    );

  // A payment checked after departure: Lakbay's decision settles the money, so there is nothing to ask for meanwhile.
  if (v.lateReviewWaiting && !v.refunds.some(isOpenRefund))
    return (
      <Gate back={back} backLabel="Booking details" icon="clock" title="Lakbay is reviewing a payment" action={<ButtonLink href={back} variant="secondary">Booking details</ButtonLink>}>
        Your payment was checked after the trip started, so Lakbay is deciding it under the agency&apos;s refund policy.
        {b.status === "awaiting_payment" ? " The booking was not fully paid, so it closes once Lakbay decides." : ""} The decision and the reason appear on the booking page. No refund is promised.
      </Gate>
    );

  if (b.status === "confirmed" && v.paid > 0) {
    const open = v.refunds.find(isOpenRefund);
    if (open) {
      const m = REFUND_STATUS[open.status];
      const words = refundPageWords(open);
      return (
        <>
          <BookingPageHead v={v} title={words.title} />
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
            <section aria-labelledby="rf-h" className="space-y-3 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="rf-h" className="text-xl font-bold">
                  <Money amount={open.amount + (open.fundCredit ?? 0)} /> {words.amountLabel}
                </h2>
                <RefundChip status={open.status} />
              </div>
              <RefundSteps refund={open} />
              <p className="text-ink-2">{open.origin === "admin" && open.status === "approved" ? "The money is sent next and recorded here with its reference number." : m.detail}</p>
              <p className="text-sm text-ink-3">
                {open.origin === "traveler" ? "Sent" : "Opened"} <span className="tabular">{formatDateTime(open.requestedAt)}</span>. {words.line}
              </p>
              {open.fundCredit ? (
                <p className="text-sm text-ink-2">
                  <Money amount={open.fundCredit} /> of it goes back to your travel fund, <Money amount={open.amount} /> in cash.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <ButtonLink href={back} variant="secondary">
                  Back to booking details
                </ButtonLink>
                {open.origin === "traveler" && !open.mandatory && open.status !== "approved" ? <WithdrawRefund refundId={open.id} back={back} /> : null}
              </div>
            </section>
            <LedgerCard v={v} />
          </div>
        </>
      );
    }
    // The terms this booking was made under; later package edits don't change them.
    const terms = bookingTerms(b, v.trip.c);
    const eligible = bookingRefundEligibility(b, v.trip.c, nowOf(db));
    if (eligible.kind !== "eligible") {
      const window = terms.refundDaysBefore !== undefined && terms.refundDaysBefore !== null ? ` (${formatRefundWindow(terms.refundDaysBefore, b.dateChange ? "the original departure date" : "departure")})` : " (until the trip started)";
      const user = currentUser(db);
      const refusal = user ? seatReleaseRefusal(db, { bookingId: b.id, travelerId: user.id }) : "Sign in again to continue.";
      return (
        <NoRefundView
          v={v}
          title={eligible.kind === "non_refundable" ? "This package is non-refundable" : "The refund window has closed"}
          why={
            eligible.kind === "non_refundable"
              ? `${v.trip.organizer.brand} set this package as non-refundable when you booked, so cancelling won't bring a refund.`
              : `Refunds on this package were open until ${formatDate(eligible.deadline)}${window}. That date has passed, so cancelling won't bring a refund.`
          }
          policy={terms.refundPolicy}
          refusal={refusal}
        />
      );
    }
    return <RefundForm v={v} deadline={eligible.deadline} policy={terms.refundPolicy} />;
  }

  const submitted = v.payments.some((p) => p.status === "submitted");
  const partPaid = b.status === "awaiting_payment" && v.paid > 0;
  const why = partPaid && !submitted
    ? { title: "Part of your payment has arrived", body: "Send the rest to confirm, or let the hold end and what you paid is refunded in full." }
    : submitted
    ? {
        title: "Your receipt is being checked",
        body: `You can't cancel while Lakbay is checking your receipt. Wait for their answer, or message the organizer if you need to stop.`,
      }
    : b.status === "completed"
      ? { title: "This trip is over", body: "A completed booking can't be cancelled." }
      : { title: "This booking is already closed", body: "It was declined, expired or cancelled, so there is nothing to cancel." };
  return (
    <Gate back={back} backLabel="Booking details" icon="info" title={why.title} action={<ButtonLink href={back} variant="secondary">Booking details</ButtonLink>}>
      {why.body}
    </Gate>
  );
}

/** Changed your mind: the booking simply carries on. */
function WithdrawRefund({ refundId, back }: { refundId: string; back: string }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const { busy, error, run } = useSubmit();
  return (
    <>
      <Button type="button" variant="quiet" loading={busy} onClick={() => user && run(() => repo.withdrawRefund({ refundId, travelerId: user.id }), back)}>
        Withdraw request
      </Button>
      {error ? (
        <p role="alert" className="w-full text-sm text-danger">
          {error}
        </p>
      ) : null}
    </>
  );
}

function useSubmit() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const run = (fn: () => void, then: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      fn();
      router.push(then);
    } catch (e) {
      sending.current = false;
      setBusy(false);
      setError(e instanceof RuleError ? e.message : "Something went wrong. Try again.");
    }
  };
  return { busy, error, run };
}

function CancelForm({ v }: { v: BookingView }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const b = v.booking;
  const [reason, setReason] = useState("");
  const { busy, error, run } = useSubmit();
  const pending = b.status === "pending";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    run(() => repo.cancelBooking({ bookingId: b.id, travelerId: user.id, reason: reason.trim() || undefined }), `/bookings/${b.id}`);
  };

  return (
    <>
      <BookingPageHead v={v} title="Cancel this request" progress={false} />
      <form onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Cancel request">
        <div className="space-y-5">
          <section aria-labelledby="what-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="what-h" className="text-lg font-bold">
              What happens
            </h2>
            <ul className="mt-2 space-y-2 text-ink-2">
              <Bullet>
                {b.seats === 1 ? "Your seat is cancelled." : `All ${b.seats} seats (${b.travelerNames.join(", ")}) are cancelled. You can't cancel single seats.`}
              </Bullet>
              <Bullet>Nothing has been paid, so there is nothing to refund.</Bullet>
              <Bullet>
                The held {b.seats === 1 ? "slot goes" : "slots go"} back to {v.trip.organizer.brand}, and they are told
                {pending ? " so they don't need to answer." : "."}
              </Bullet>
              <Bullet>This can&apos;t be undone. To go later, send a new request if slots are still open.</Bullet>
            </ul>
          </section>
          <Field label="Reason (optional)" hint="Shared with the organizer.">
            {(ids) => <Textarea {...ids} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />}
          </Field>
          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Not cancelled">
                {error}
              </Notice>
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
              Keep my booking
            </ButtonLink>
            <Button type="submit" variant="danger" loading={busy}>
              <Icon name="ban" size={18} />
              {busy ? "Cancelling" : `Cancel booking for ${b.seats} ${b.seats === 1 ? "joiner" : "joiners"}`}
            </Button>
          </div>
        </div>
        <LedgerCard v={v} />
      </form>
    </>
  );
}

function RefundForm({ v, deadline, policy }: { v: BookingView; deadline: string | null; policy: string }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const b = v.booking;
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const { busy, error, run } = useSubmit();
  const invalid = reason.trim().length === 0;
  const percent = feePercent(b, v.trip.c);
  const back = refundAfterFee(v.paid, percent);
  const cash = Math.min(back, v.payments.filter((p) => p.status === "verified" && p.method !== "fund").reduce((n, p) => n + p.amount, 0));
  const showError = (touched || tried) && invalid;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (invalid) {
      ref.current?.focus();
      return;
    }
    if (!user) return;
    run(() => repo.requestRefund({ bookingId: b.id, travelerId: user.id, reason: reason.trim() }), `/bookings/${b.id}`);
  };

  return (
    <>
      <BookingPageHead v={v} title="Ask for a refund" progress={false} />
      <form noValidate onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Refund request">
        <div className="space-y-5">
          <section aria-labelledby="pol-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="pol-h" className="text-xl font-bold">
              You get back <Money amount={back} /> of the <Money amount={v.paid} /> you paid
            </h2>
            <dl className="mt-3 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
              <dt className="text-ink-3">Paid and verified</dt>
              <dd className="text-right font-semibold">
                <Money amount={v.paid} />
              </dd>
              <dt className="text-ink-3">Processing fee ({percent}%)</dt>
              <dd className="text-right font-semibold">
                <Money amount={v.paid - back} />
              </dd>
              <dt className="border-t border-line pt-1 font-semibold text-ink">You get back</dt>
              <dd className="border-t border-line pt-1 text-right font-semibold">
                <Money amount={back} />
              </dd>
            </dl>
            {back > cash ? (
              <p className="mt-3 text-sm font-semibold">
                <Money amount={back - cash} /> of it goes back to your travel fund, <Money amount={cash} /> in cash.
              </p>
            ) : null}
            <p className="mt-3 text-sm text-ink-2">
              Covers the whole booking, {b.seats} {b.seats === 1 ? "joiner" : "joiners"}.{deadline ? ` Refunds on this package are open until ${formatDate(deadline)}.` : ""}{" "}
              {v.trip.organizer.brand} approves it first, then Lakbay, and the money is sent with a reference number.
            </p>
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-sm font-semibold text-ink-3">Refund policy for this trip</p>
              <p className="mt-0.5 max-w-[65ch] text-ink-2">{policy}</p>
            </div>
          </section>
          <Field label="Why are you cancelling?" hint="Required. The organizer reads this before deciding." error={showError ? "Tell the organizer why you are cancelling." : undefined}>
            {(ids) => (
              <Textarea
                {...ids}
                ref={ref}
                required
                aria-invalid={showError}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                onBlur={() => setTouched(true)}
                maxLength={500}
                rows={4}
              />
            )}
          </Field>
          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Request not sent">
                {error}
              </Notice>
            </div>
          ) : null}
          <p className="text-sm text-ink-2">Your seat stays booked until the organizer decides.</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
              Keep my booking
            </ButtonLink>
            <Button type="submit" variant="danger" loading={busy}>
              <Icon name="refund" size={18} />
              {busy ? "Sending request" : "Send refund request"}
            </Button>
          </div>
                  </div>
        <LedgerCard v={v} />
      </form>
    </>
  );
}

/**
 * No refund is possible (non-refundable, or the window closed). Keeping the booking stays the easy
 * way out; giving the seat up is the outlined danger button, and a confirm sheet says plainly that
 * the money does not come back before anything happens. No orange here: neither choice is a "next step".
 */
function NoRefundView({ v, title, why, policy, refusal }: { v: BookingView; title: string; why: string; policy: string; refusal: string | null }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const b = v.booking;
  const org = v.trip.organizer.brand;
  const back = `/bookings/${b.id}`;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { busy, error, run } = useSubmit();
  const slots = b.seats === 1 ? "slot" : `${b.seats} slots`;

  const confirm = (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    run(() => repo.releaseSeat({ bookingId: b.id, travelerId: user.id, reason: reason.trim() || undefined }), back);
  };

  return (
    <>
      <BookingPageHead v={v} title={title} progress={false} />
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
        <div className="space-y-5">
          <section aria-labelledby="nr-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="nr-h" className="text-lg font-bold">
              You have paid <Money amount={v.paid} />
            </h2>
            <p className="mt-1.5 max-w-[65ch] text-ink-2">{why}</p>
            <div className="mt-3 border-t border-line pt-3">
              <p className="text-sm font-semibold text-ink-3">{org}&apos;s refund policy for your booking</p>
              <p className="mt-0.5 max-w-[65ch] text-ink-2">{policy}</p>
            </div>
          </section>

          <section aria-labelledby="opt-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="opt-h" className="text-lg font-bold">
              If you can&apos;t go
            </h2>
            <ul className="mt-2 space-y-2 text-ink-2">
              <Bullet>
                <strong className="font-semibold text-ink">Keep your booking.</strong> Your {slots} stay yours, and you can message {org} if something came up. For a
                genuine problem with the trip or the organizer, use <strong className="font-semibold text-ink">Report a problem with this booking</strong>{" "}
                on your booking page, and an admin will look at it.
              </Bullet>
              <Bullet>
                <strong className="font-semibold text-ink">Give up your seat.</strong> The booking is cancelled{b.seats > 1 ? ` for all ${b.seats} joiners` : ""} and {org} knows not to wait for you. Your{" "}
                {slots} {b.seats === 1 ? "stays" : "stay"} empty and {b.seats === 1 ? "is" : "are"} not sold to anyone else. The <Money amount={v.paid} /> you paid does not come back.
              </Bullet>
            </ul>
          </section>

          {refusal ? (
            <Notice tone="info" icon="info" title="You can't give up your seat right now">
              {refusal}
            </Notice>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ButtonLink href={back} variant="secondary">
              Keep my booking
            </ButtonLink>
            {refusal ? null : (
              <Button variant="danger" onClick={() => setOpen(true)} aria-haspopup="dialog">
                <Icon name="ban" size={18} />
                Give up my seat
              </Button>
            )}
          </div>
        </div>
        <LedgerCard v={v} />
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        dismiss="closerequest"
        title="Give up your seat?"
        description={`${v.trip.c.name} · booking ${b.id}`}
      >
        <form onSubmit={confirm} aria-label="Give up my seat" className="space-y-4">
          <div className="rounded-md border border-danger/25 bg-danger-wash px-3.5 py-3">
            <p className="font-semibold text-ink">
              The <Money amount={v.paid} /> you paid will not come back.
            </p>
            <p className="mt-0.5 text-sm text-ink-2">
              Your booking has no refund, so {org} keeps it.
              {v.remaining > 0 ? (
                <>
                  {" "}
                  The <Money amount={v.remaining} /> still unpaid is no longer due, so you owe nothing more.
                </>
              ) : (
                " You owe nothing more."
              )}
            </p>
          </div>
          <ul className="space-y-2 text-ink-2">
            <Bullet>
              Your booking is cancelled{b.seats > 1 ? ` for all ${b.seats} joiners (${b.travelerNames.join(", ")})` : ""}.
            </Bullet>
            <Bullet>
              {org} is told you won&apos;t come. The {slots} {b.seats === 1 ? "stays" : "stay"} empty: nobody else can book {b.seats === 1 ? "it" : "them"}.
            </Bullet>
            <Bullet>This can&apos;t be undone. To go later, you would book again if slots are open.</Bullet>
          </ul>
          <Field label="Reason (optional)" hint={`Shared with ${org}.`}>
            {(ids) => <Textarea {...ids} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />}
          </Field>
          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Your seat was not given up">
                {error}
              </Notice>
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Keep my booking
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              <Icon name="ban" size={18} />
              {busy ? "Giving up your seat" : "Give up my seat"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <Icon name="chevron-right" size={18} className="mt-0.5 flex-none text-ink-3" />
      <span>{children}</span>
    </li>
  );
}
