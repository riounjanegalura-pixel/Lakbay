"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { RuleError, currentUser, nowOf, refundEligibility, repo, useDb, type BookingView } from "@/lib/db/repo";
import { formatDate, formatDateTime, formatPeso } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";
import { REFUND_STATUS, RefundChip } from "./refund-chip";
import { dateChangeOpen } from "./booking-progress";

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

  // Refund requests pause while a date change waits; cancelling there gives a full refund instead.
  if (dateChangeOpen(v))
    return (
      <Gate back={back} backLabel="Booking details" icon="calendar" title="The trip dates changed" action={<ButtonLink href={back} variant="primary">Answer the date change</ButtonLink>}>
        {v.trip.organizer.brand} moved this trip. On the booking page you can accept the new dates, or cancel and get a full refund of what you paid.
      </Gate>
    );

  if (b.status === "confirmed" && v.paid > 0) {
    const open = v.refunds.find((x) => x.status === "requested" || x.status === "approved");
    if (open) {
      const m = REFUND_STATUS[open.status];
      return (
        <>
          <BookingPageHead v={v} title="Refund request" />
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
            <section aria-labelledby="rf-h" className="space-y-3 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="rf-h" className="text-xl font-bold">
                  <Money amount={open.amount} /> requested
                </h2>
                <RefundChip status={open.status} />
              </div>
              <p className="text-ink-2">{m.detail}</p>
              <p className="text-sm text-ink-3">
                Sent <span className="font-mono tabular">{formatDateTime(open.requestedAt)}</span>. Your reason: {open.reason}
              </p>
              <ButtonLink href={back} variant="secondary">
                Back to booking details
              </ButtonLink>
            </section>
            <LedgerCard v={v} />
          </div>
        </>
      );
    }
    const eligible = refundEligibility(v.trip.c, nowOf(db));
    if (eligible.kind !== "eligible")
      return (
        <Gate back={back} backLabel="Booking details" icon="ban" title={eligible.kind === "non_refundable" ? "This package is non-refundable" : "The refund window has closed"} action={<ButtonLink href={back} variant="secondary">Keep my booking</ButtonLink>}>
          {eligible.kind === "non_refundable"
            ? `You have paid ${formatPeso(v.paid)}. ${v.trip.organizer.brand} set this package as non-refundable, so cancelling now won't bring a refund. Their policy: ${v.trip.c.refundPolicy}`
            : `Refunds on this package were open until ${formatDate(eligible.deadline)} (${v.trip.c.refundDaysBefore} days before departure). Their policy: ${v.trip.c.refundPolicy} You can still message ${v.trip.organizer.brand} if something came up.`}
        </Gate>
      );
    return <RefundForm v={v} deadline={eligible.deadline} />;
  }

  const submitted = v.payments.some((p) => p.status === "submitted");
  const why = submitted
    ? {
        title: "Your receipt is being checked",
        body: `You can't cancel while ${v.trip.organizer.brand} is checking your receipt. Wait for their answer, or message the organizer if you need to stop.`,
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
      <BookingPageHead v={v} title="Cancel this request" />
      <form onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Cancel request">
        <div className="space-y-5">
          <section aria-labelledby="what-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="what-h" className="text-lg font-bold">
              What happens
            </h2>
            <ul className="mt-2 space-y-2 text-ink-2">
              <Bullet>
                The whole booking is cancelled: {b.seats === 1 ? "your seat" : `all ${b.seats} seats (${b.travelerNames.join(", ")})`}. You can&apos;t cancel
                single seats.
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
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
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

function RefundForm({ v, deadline }: { v: BookingView; deadline: string | null }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const b = v.booking;
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const { busy, error, run } = useSubmit();
  const invalid = reason.trim().length === 0;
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
      <BookingPageHead v={v} title="Cancel and ask for a refund" />
      <form noValidate onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Refund request">
        <div className="space-y-5">
          <Notice tone="ok" icon="refund" title="You are eligible for a refund">
            You have paid <Money amount={v.paid} />{deadline ? <>, and refunds on this package are open until {formatDate(deadline)}</> : null}. Send the request and {v.trip.organizer.brand} processes
            the refund on their side, sends it to you directly and records it here. If you disagree, an admin can review it.
          </Notice>
          <section aria-labelledby="pol-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="pol-h" className="text-lg font-bold">
              Refund policy for this trip
            </h2>
            <p className="mt-1.5 max-w-[65ch] text-ink-2">{v.trip.c.refundPolicy}</p>
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-sm">
              <div>
                <dt className="inline text-ink-3">Paid and verified: </dt>
                <dd className="inline font-semibold">
                  <Money amount={v.paid} />
                </dd>
              </div>
              <div>
                <dt className="inline text-ink-3">Covers: </dt>
                <dd className="inline font-semibold">
                  the whole booking, {b.seats} {b.seats === 1 ? "joiner" : "joiners"}
                </dd>
              </div>
            </dl>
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
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
              Keep my booking
            </ButtonLink>
            <Button type="submit" variant="danger" loading={busy}>
              <Icon name="refund" size={18} />
              {busy ? "Sending request" : "Send refund request"}
            </Button>
          </div>
          <p className="text-sm text-ink-3">Your seat stays booked until the organizer decides.</p>
        </div>
        <LedgerCard v={v} />
      </form>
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
