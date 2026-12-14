"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LAKBAY_BANK, LAKBAY_GCASH, RuleError, currentUser, nowOf, repo, useDb, type BookingView, type Payment, type PaymentMethod } from "@/lib/db/repo";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { CopyButton } from "@/components/ui/copy-button";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { SubmitBar } from "@/components/ui/submit-bar";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";
import { METHOD } from "./booking-labels";
import { lateClosedWords } from "./late-review-words";
import { QrPay } from "./qr-pay";
import { ReceiptUpload, type Receipt } from "./receipt-upload";
import { dateChangeOpen, gaveUpSeat } from "./booking-progress";

const KIND: Record<Payment["kind"], string> = { full: "Full payment", down: "Down payment", balance: "Balance" };
const HELD = "Lakbay holds your payment and releases it to the organizer later.";

export function PayView({ id }: { id: string }) {
  const db = useDb();
  const [sent, setSent] = useState(false);
  // The last QR code seen waiting here, so we can say so when it is paid.
  const [watched, setWatched] = useState<string>();
  const waitingQr = db?.bookings.find((x) => x.id === id)?.qr?.intentId;
  if (waitingQr && waitingQr !== watched) setWatched(waitingQr);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) titleRef.current?.focus();
  }, [sent]);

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
                PayMongo confirmed your <Money amount={qrPaid.amount} /> QR payment, so nobody needs to check it. Your booking is confirmed.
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
        <BookingPageHead v={v} title="Receipt is being checked" titleRef={titleRef} />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            {sent ? (
              <Notice tone="ok" icon="check" title="Receipt sent">
                Lakbay has been told. Your slots stay held while it checks, so there is no deadline now.
              </Notice>
            ) : null}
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
        <BookingPageHead v={v} title="Fully paid" titleRef={titleRef} />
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

  return <PayForm v={v} full={v.seatRoom} onSent={() => setSent(true)} />;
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
        {METHOD[p.method]} · uploaded <span className="tabular">{formatDateTime(p.submittedAt)}</span>. Lakbay checks it against what it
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

/** `full`: the trip no longer has room for this booking (free seats left). Nothing is asked for then: no QR code, no amount, no account. Only a receipt for money already sent, to refund. */
function PayForm({ v, full, onSent }: { v: BookingView; full: number | null; onSent: () => void }) {
  const db = useDb();
  const b = v.booking;
  const next = v.nextRequired!;
  const [method, setMethod] = useState<PaymentMethod>("gcash");
  const [reference, setReference] = useState("");
  const [referenceError, setReferenceError] = useState<string>();
  const referenceRef = useRef<HTMLInputElement>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const rejected = [...v.payments].reverse().find((p) => p.status === "rejected" && p.kind === next.kind);
  const isRejected = b.paymentStatus === "receipt_rejected" && rejected;
  const user = db ? currentUser(db) : null;
  // QR is the main way; the receipt form is the backup, and opens by itself after a rejected receipt.
  const [chosenReceipt, setUseReceipt] = useState(!!isRejected);
  const useReceipt = chosenReceipt || full !== null;
  const title =
    full !== null
      ? full === 0
        ? "This trip is full"
        : `Only ${full} slot${full === 1 ? "" : "s"} left`
      : isRejected
        ? "Upload a new receipt"
        : next.kind === "balance"
          ? "Pay your balance"
          : "Pay for your trip";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || !user) return;
    setRuleError(null);
    if (!reference.trim()) {
      setReferenceError("Enter the reference number on your receipt.");
      referenceRef.current?.focus();
      return;
    }
    if (!receipt) {
      setFileError("Attach a photo or PDF of your receipt.");
      fileRef.current?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      repo.submitReceipt({ bookingId: b.id, travelerId: user.id, method, referenceNumber: reference, receiptName: receipt.name, receiptData: receipt.data });
      // The page re-renders into "Receipt is being checked" and focus moves to its title.
      onSent();
    } catch (err) {
      sending.current = false;
      setBusy(false);
      setRuleError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  const [bankName, bankAcct, bankHolder] = LAKBAY_BANK.split(" · ");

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
            <p className="mt-1">
              <strong>Already sent the money?</strong> Upload the receipt below. Your booking closes and takes no seat, and Lakbay refunds all of it once
              the receipt is checked.
            </p>
          </Notice>
        ) : null}
        {full === null && isRejected ? (
          <section aria-labelledby="rej-h" className="rounded-lg border-2 border-danger/40 bg-danger-wash p-4 sm:p-5">
            <h2 id="rej-h" className="flex items-center gap-2 text-lg font-bold text-danger">
              <Icon name="alert" size={20} />
              Lakbay rejected your receipt
            </h2>
            <blockquote className="mt-2 rounded-md border border-danger/25 bg-card px-3.5 py-2.5 text-lg leading-snug text-ink">{rejected.rejectReason}</blockquote>
            <p className="mt-2 text-sm text-ink-2">
              Rejected <span className="tabular">{rejected.decidedAt ? formatDateTime(rejected.decidedAt) : ""}</span> · {rejected.receiptName}. Fix
              what they asked for, then upload the corrected receipt below.
            </p>
          </section>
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

      {!useReceipt ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-6">
            {user ? <QrPay v={v} travelerId={user.id} /> : null}
            <p className="flex gap-2 text-sm text-ink-2">
              <Icon name="shield" size={18} className="mt-px text-harbor" />
              {HELD}
            </p>
            <Button type="button" variant="secondary" className="max-w-full whitespace-normal" onClick={() => setUseReceipt(true)}>
              Pay another way and upload a receipt
            </Button>
          </div>
          <LedgerCard v={v} />
        </div>
      ) : (
      <form noValidate onSubmit={submit} aria-label="Upload a payment receipt" className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
        <div className="space-y-8">
          {full === null ? (
            <Button type="button" variant="secondary" onClick={() => setUseReceipt(false)}>
              Pay by QR instead
            </Button>
          ) : null}
          {full === null ? (
          <section aria-labelledby="send-h" className="space-y-4">
            <div>
              <h2 id="send-h" className="text-xl font-bold">
                <span className="font-mono text-base text-harbor">1</span> Send <Money amount={next.amount} /> to Lakbay
              </h2>
              <p className="mt-0.5 text-sm text-ink-3">
                {KIND[next.kind]} for {b.seats} {b.seats === 1 ? "joiner" : "joiners"}. Send the exact amount.
              </p>
              <div className="mt-2">
                <CopyButton value={String(next.amount)} text="Copy amount" label={`Copy amount, ${next.amount} pesos`} />
              </div>
            </div>

            <fieldset>
              <legend className="field-label">How you&apos;ll pay</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["gcash", "bank"] as const).map((m) => (
                  <label
                    key={m}
                    className={cx(
                      "choice flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5",
                      method === m ? "border-harbor bg-harbor-wash/50" : "border-line-2",
                    )}
                  >
                    <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="size-[1.125rem]" />
                    <span className="font-semibold">{METHOD[m]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {method === "gcash" ? (
              <dl className="divide-y divide-line rounded-lg border border-line bg-card">
                <Detail term="GCash number" value={LAKBAY_GCASH} copy={LAKBAY_GCASH.replace(/\s+/g, "")} copyLabel="Copy GCash number" />
                <Detail term="Account name" value="Lakbay" />
              </dl>
            ) : (
              <dl className="divide-y divide-line rounded-lg border border-line bg-card">
                <Detail term="Bank" value={bankName} />
                <Detail term="Account number" value={bankAcct} copy={bankAcct.replace(/\s+/g, "")} copyLabel="Copy account number" />
                <Detail term="Account name" value={bankHolder} />
              </dl>
            )}
            <p className="flex gap-2 text-sm text-ink-2">
              <Icon name="shield" size={18} className="mt-px text-harbor" />
              {HELD}
            </p>
          </section>
          ) : (
            <fieldset>
              <legend className="field-label">How you sent it</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["gcash", "bank"] as const).map((m) => (
                  <label
                    key={m}
                    className={cx(
                      "choice flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5",
                      method === m ? "border-harbor bg-harbor-wash/50" : "border-line-2",
                    )}
                  >
                    <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="size-[1.125rem]" />
                    <span className="font-semibold">{METHOD[m]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <section aria-labelledby="up-h" className="space-y-3">
            <h2 id="up-h" className="text-xl font-bold">
              {full === null ? <span className="font-mono text-base text-harbor">2</span> : null} Upload the receipt
            </h2>
            <Field label="Reference number" hint="From your GCash or bank receipt." error={referenceError}>
              {(ids) => (
                <Input
                  {...ids}
                  ref={referenceRef}
                  autoComplete="off"
                  maxLength={40}
                  required
                  className="font-mono tabular"
                  value={reference}
                  onChange={(e) => {
                    setReference(e.target.value);
                    setReferenceError(undefined);
                  }}
                />
              )}
            </Field>
            <ReceiptUpload
              label={`Receipt for ${METHOD[method]} payment`}
              value={receipt}
              onChange={(r) => {
                setReceipt(r);
                if (r) setFileError(null);
              }}
              error={fileError}
              onError={setFileError}
              inputRef={fileRef}
            />
            {ruleError ? (
              <div role="alert">
                <Notice tone="danger" icon="alert" title="The receipt wasn't sent">
                  {ruleError}
                </Notice>
              </div>
            ) : null}
            <p className="text-sm text-ink-3">
              {full === null ? "Lakbay verifies it. Your hold stops counting down as soon as it's sent." : "Lakbay checks it and refunds all of the money that arrived."}
            </p>
          </section>
        </div>
        <LedgerCard v={v} className="lg:row-span-2" />
        {/* Last in the form so it can stay sticky across the whole form on phones and tablets.
            Nothing focusable sits between the upload and here, so the tab order is unchanged. */}
        <SubmitBar
          figureLabel={full === null ? `${KIND[next.kind]} to send` : "Booking"}
          figure={full === null ? <Money amount={next.amount} /> : "Closes when sent"}
        >
          <Button type="submit" variant="primary" loading={busy}>
            {busy ? "Sending receipt" : full === null ? "Send receipt to Lakbay" : "Send receipt for a refund"}
          </Button>
        </SubmitBar>
      </form>
      )}
    </>
  );
}

function Detail({ term, value, copy, copyLabel }: { term: string; value: string; copy?: string; copyLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2.5">
      <div className="min-w-0">
        <dt className="text-sm text-ink-3">{term}</dt>
        <dd className={cx("font-semibold [overflow-wrap:anywhere]", copy && "font-mono text-lg tabular")}>{value}</dd>
      </div>
      {copy && copyLabel ? <CopyButton value={copy} label={copyLabel} /> : null}
    </div>
  );
}
