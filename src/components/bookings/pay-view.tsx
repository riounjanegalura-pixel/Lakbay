"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, nowOf, repo, useDb, type BookingView, type Payment, type PaymentMethod } from "@/lib/db/repo";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { CopyButton } from "@/components/ui/copy-button";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { SubmitBar } from "@/components/ui/submit-bar";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";
import { ReceiptUpload, type Receipt } from "./receipt-upload";
import { dateChangeOpen, gaveUpSeat } from "./booking-progress";

const KIND: Record<Payment["kind"], string> = { full: "Full payment", down: "Down payment", balance: "Balance" };
const METHOD: Record<PaymentMethod, string> = { gcash: "GCash", bank: "Bank transfer", cash: "Cash" };

const NEVER = "Lakbay never receives or holds money. You pay the organizer from your own GCash or bank app; this page only records the receipt.";

export function PayView({ id }: { id: string }) {
  const db = useDb();
  const [sent, setSent] = useState(false);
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

  if (b.status === "pending") {
    return (
      <Gate back={back} backLabel="Booking details" icon="clock" title="Nothing to pay yet" action={<ButtonLink href={back} variant="secondary">Booking details</ButtonLink>}>
        {v.trip.organizer.brand} hasn&apos;t approved your request. You pay only after approval, and this page will show exactly how much.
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

  if (waiting) {
    return (
      <>
        <BookingPageHead v={v} title="Receipt is being checked" titleRef={titleRef} />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            {sent ? (
              <Notice tone="ok" icon="check" title="Receipt sent">
                {v.trip.organizer.brand} has been told. Your slots stay held while they check it, so there is no deadline now.
              </Notice>
            ) : null}
            <SubmittedReceipt p={waiting} brand={v.trip.organizer.brand} />
            <ButtonLink href={back} variant="secondary">
              Back to booking details
            </ButtonLink>
          </div>
          <LedgerCard v={v} />
        </div>
        <p className="mt-8 max-w-[65ch] text-sm text-ink-3">{NEVER}</p>
      </>
    );
  }

  if (!v.nextRequired) {
    return (
      <>
        <BookingPageHead v={v} title="Fully paid" titleRef={titleRef} />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
          <div className="space-y-4">
            <Notice tone="ok" icon="check" title="Nothing left to pay">
              Every payment on this booking has been verified by {v.trip.organizer.brand}.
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

  return <PayForm v={v} onSent={() => setSent(true)} />;
}

function SubmittedReceipt({ p, brand }: { p: Payment; brand: string }) {
  return (
    <section aria-labelledby="sub-h" className="rounded-lg border border-harbor/25 bg-harbor-wash p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sub-h" className="text-lg font-bold text-harbor-ink">
          {KIND[p.kind]}: <Money amount={p.amount} />
        </h2>
        <StatusChip kind="receipt" status="submitted" />
      </div>
      <p className="mt-1 text-sm text-ink-2">
        {METHOD[p.method]} · uploaded <span className="font-mono tabular">{formatDateTime(p.submittedAt)}</span>. {brand} checks it against what they
        received. You can&apos;t change it while it&apos;s being checked; message the organizer if something is wrong.
      </p>
      <div className="mt-3 flex items-center gap-3 rounded-md border border-line bg-card p-3">
        {p.receiptData ? (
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

function PayForm({ v, onSent }: { v: BookingView; onSent: () => void }) {
  const db = useDb();
  const b = v.booking;
  const org = v.trip.organizer;
  const next = v.nextRequired!;
  const hasGcash = Boolean(org.gcashNumber.trim());
  const hasBank = Boolean(org.bankDetails.trim());
  const [method, setMethod] = useState<PaymentMethod>(hasGcash ? "gcash" : "bank");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const rejected = [...v.payments].reverse().find((p) => p.status === "rejected" && p.kind === next.kind);
  const isRejected = b.paymentStatus === "receipt_rejected" && rejected;
  const title = isRejected ? "Upload a new receipt" : next.kind === "balance" ? "Pay your balance" : "Pay and upload your receipt";
  const user = db ? currentUser(db) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || !user) return;
    setRuleError(null);
    if (!receipt) {
      setFileError("Attach a photo or PDF of your receipt.");
      fileRef.current?.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      repo.submitReceipt({ bookingId: b.id, travelerId: user.id, method, receiptName: receipt.name, receiptData: receipt.data });
      // The page re-renders into "Receipt is being checked" and focus moves to its title.
      onSent();
    } catch (err) {
      sending.current = false;
      setBusy(false);
      setRuleError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  const bank = org.bankDetails.split(" · ").map((s) => s.trim());
  const [bankName, bankAcct, bankHolder] = bank.length === 3 ? bank : [null, org.bankDetails, null];

  return (
    <>
      <BookingPageHead v={v} title={title} />

      <div className="mt-4 space-y-3">
        {isRejected ? (
          <section aria-labelledby="rej-h" className="rounded-lg border-2 border-danger/40 bg-danger-wash p-4 sm:p-5">
            <h2 id="rej-h" className="flex items-center gap-2 text-lg font-bold text-danger">
              <Icon name="alert" size={20} />
              {org.brand} rejected your receipt
            </h2>
            <blockquote className="mt-2 rounded-md border border-danger/25 bg-card px-3.5 py-2.5 text-lg leading-snug text-ink">{rejected.rejectReason}</blockquote>
            <p className="mt-2 text-sm text-ink-2">
              Rejected <span className="font-mono tabular">{rejected.decidedAt ? formatDateTime(rejected.decidedAt) : ""}</span> · {rejected.receiptName}. Fix
              what they asked for, then upload the corrected receipt below.
            </p>
          </section>
        ) : null}
        {b.status === "awaiting_payment" && v.holdDeadline ? (
          <Notice tone="warn" icon="hourglass" title="Your slots are held until you upload">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span>Upload within</span>
              <Countdown to={v.holdDeadline} className="text-ink" />
            </p>
            <p className="mt-0.5">If no receipt arrives in time, the hold expires and the slots go to other joiners.</p>
          </Notice>
        ) : null}
        {v.overdue ? (
          <Notice tone="danger" icon="alert" title="Your balance is overdue">
            It was due on <span className="font-mono tabular">{formatDate(b.balanceDueDate)}</span>.{" "}
            {v.graceEndsAt ? (
              <>
                After <span className="font-mono tabular">{formatDateTime(v.graceEndsAt)}</span> the organizer may cancel the booking. Pay now to keep your seat.
              </>
            ) : null}
          </Notice>
        ) : next.kind === "balance" ? (
          <Notice tone="info" icon="calendar" title={`Balance due ${formatDate(b.balanceDueDate)}`}>
            Your booking is confirmed. Pay the rest before the due date.
          </Notice>
        ) : null}
      </div>

      <form noValidate onSubmit={submit} aria-label="Upload a payment receipt" className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10">
        <div className="space-y-8">
          <section aria-labelledby="send-h" className="space-y-4">
            <div>
              <h2 id="send-h" className="text-xl font-bold">
                <span className="font-mono text-base text-harbor">1</span> Send <Money amount={next.amount} /> to {org.brand}
              </h2>
              <p className="mt-0.5 text-sm text-ink-3">
                {KIND[next.kind]} for {b.seats} {b.seats === 1 ? "joiner" : "joiners"}. Send the exact amount.
              </p>
              <div className="mt-2">
                <CopyButton value={String(next.amount)} text="Copy amount" label={`Copy amount, ${next.amount} pesos`} />
              </div>
            </div>

            {!hasGcash && !hasBank ? (
              <Notice tone="warn" icon="info" title="The organizer hasn't added payment details">
                Ask {org.brand} how to pay before sending money.
              </Notice>
            ) : (
              <fieldset>
                <legend className="field-label">How you&apos;ll pay</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["gcash", "bank"] as const)
                    .filter((m) => (m === "gcash" ? hasGcash : hasBank))
                    .map((m) => (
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

            {hasGcash && method === "gcash" ? (
              <dl className="divide-y divide-line rounded-lg border border-line bg-card">
                <Detail term="GCash number" value={org.gcashNumber} copy={org.gcashNumber.replace(/\s+/g, "")} copyLabel="Copy GCash number" />
                <Detail term="Account name" value={org.brand} />
              </dl>
            ) : null}
            {hasBank && method === "bank" ? (
              <dl className="divide-y divide-line rounded-lg border border-line bg-card">
                {bankName ? <Detail term="Bank" value={bankName} /> : null}
                <Detail term="Account number" value={bankAcct ?? org.bankDetails} copy={(bankAcct ?? org.bankDetails).replace(/\s+/g, "")} copyLabel="Copy account number" />
                {bankHolder ? <Detail term="Account name" value={bankHolder} /> : null}
              </dl>
            ) : null}
            <p className="flex gap-2 text-sm text-ink-2">
              <Icon name="shield" size={18} className="mt-px text-harbor" />
              {NEVER}
            </p>
          </section>

          <section aria-labelledby="up-h" className="space-y-3">
            <h2 id="up-h" className="text-xl font-bold">
              <span className="font-mono text-base text-harbor">2</span> Upload the receipt
            </h2>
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
            <p className="text-sm text-ink-3">The organizer verifies it. Your hold stops counting down as soon as it&apos;s sent.</p>
          </section>
        </div>
        <LedgerCard v={v} className="lg:row-span-2" />
        {/* Last in the form so it can stay sticky across the whole form on phones and tablets.
            Nothing focusable sits between the upload and here, so the tab order is unchanged. */}
        <SubmitBar figureLabel={`${KIND[next.kind]} to send`} figure={<Money amount={next.amount} />}>
          <Button type="submit" variant="primary" loading={busy}>
            {busy ? "Sending receipt" : "Send receipt to the organizer"}
          </Button>
        </SubmitBar>
      </form>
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
