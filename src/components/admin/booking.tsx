"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { bookingView, latePaymentsForAdmin, type BookingView, type DbState } from "@/lib/db/repo";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { KIND_LABEL, METHOD } from "@/components/bookings/booking-labels";
import { RefundChip } from "@/components/bookings/refund-chip";
import { PageHead } from "@/components/organizer/kit";
import { ButtonLink } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { Card, EmptyState, Money } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import { AdminScreen, type AdminCtx } from "./admin-screen";
import { historyItems } from "./evidence";

/**
 * One booking, read-only, for the admin coming from the audit log. It leaves out
 * birth dates, emergency contacts, receipt pictures and every chat.
 */
export function AdminBooking({ id }: { id: string }) {
  return <AdminScreen title="Booking record">{(ctx) => <Record ctx={ctx} id={id} />}</AdminScreen>;
}

function Record({ ctx, id }: { ctx: AdminCtx; id: string }) {
  const v = bookingView(ctx.db, id);

  // The page draws after the store loads, so the browser's own jump to #payments finds nothing.
  useEffect(() => {
    if (window.location.hash === "#payments") document.getElementById("payments")?.scrollIntoView();
  }, [id]);

  const back = (
    <ButtonLink href="/admin/audit" variant="secondary">
      Back to the audit log
    </ButtonLink>
  );
  if (!v)
    return (
      <>
        <h1 className="sr-only">Booking record</h1>
        <EmptyState as="h2" icon="ticket" title="Booking not found" action={back}>
          <p>
            No booking has the reference <span className="font-mono [overflow-wrap:anywhere]">{id}</span>.
          </p>
        </EmptyState>
      </>
    );

  const { booking: b, trip } = v;
  const [lead, ...joiners] = b.travelerNames;
  return (
    <>
      <PageHead title="Booking record">
        Read only. Reference <span className="font-mono [overflow-wrap:anywhere]">{b.id}</span>
      </PageHead>

      <Card as="div">
        <div className="flex flex-wrap gap-2">
          <StatusChip kind="booking" status={b.status} />
          <StatusChip kind="payment" status={b.paymentStatus} refund={v.openRefund} />
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Fact term="Trip">
            <Link href={`/trips/${trip.pkg.id}`} className="inline-flex min-h-(--target-size) items-center font-semibold text-harbor-ink">
              {trip.c.name || "Untitled"}
            </Link>
            <span className="block font-mono text-sm tabular text-ink-3">{formatDateRange(trip.c.startDate, trip.c.endDate)}</span>
          </Fact>
          <Fact term="Organizer">{trip.organizer.brand}</Fact>
          <Fact term="Lead traveler">{lead}</Fact>
          <Fact term="Joiners">{joiners.length ? joiners.join(", ") : "Nobody else"}</Fact>
        </dl>
      </Card>

      <Payments v={v} />

      <LateReviews db={ctx.db} v={v} />

      {v.refunds.length ? (
        <Section id="refunds" title="Refunds">
          {v.refunds.map((r) => (
            <li key={r.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Money amount={r.amount} className="font-semibold" />
                <RefundChip status={r.status} />
              </div>
              <p className="mt-1 text-sm text-ink-2 [overflow-wrap:anywhere]">{r.reason}</p>
              {r.fundCredit ? (
                <p className="text-sm text-ink-2">
                  To Lakbay credit: <Money amount={r.fundCredit} />
                </p>
              ) : null}
              <p className="text-sm text-ink-3 [overflow-wrap:anywhere]">
                {r.origin === "admin" ? "Decided by Lakbay after a payment review" : "Requested"} <When at={r.requestedAt} />
                {r.reference ? (
                  <>
                    , reference <span className="font-mono">{r.reference}</span>
                  </>
                ) : null}
              </p>
              {r.decisionNote ? <p className="text-sm text-ink-3 [overflow-wrap:anywhere]">Decision note: {r.decisionNote}</p> : null}
            </li>
          ))}
        </Section>
      ) : null}

      <section aria-labelledby="history" className="mt-6">
        <h2 id="history" className="mb-3 text-xl font-bold">
          History
        </h2>
        <Timeline label="Booking history, oldest first" items={historyItems(b.timeline, trip.organizer.brand)} />
      </section>

      <div className="mt-6">{back}</div>
    </>
  );
}

function Payments({ v }: { v: BookingView }) {
  return (
    <Section
      id="payments"
      title="Payments"
      summary={
        <>
          Total <Money amount={v.total} />, paid and verified <Money amount={v.paid} />
        </>
      }
    >
      {v.payments.length === 0 ? <li className="px-4 py-3 text-ink-3">No payments on this booking.</li> : null}
      {v.payments.map((p) => (
        <li key={p.id} className="px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {KIND_LABEL[p.kind]} <Money amount={p.amount} />
            </span>
            <StatusChip kind="receipt" status={p.status} />
          </div>
          <p className="mt-1 text-sm text-ink-2 [overflow-wrap:anywhere]">
            {METHOD[p.method]}, reference <span className="font-mono">{p.referenceNumber || "none"}</span>
          </p>
          <p className="text-sm text-ink-3">
            Sent <When at={p.submittedAt} />
            {p.decidedAt ? (
              <>
                , checked <When at={p.decidedAt} />
              </>
            ) : null}
          </p>
          {p.rejectReason && p.status === "rejected" ? <p className="text-sm text-danger [overflow-wrap:anywhere]">Rejected: {p.rejectReason}</p> : null}
        </li>
      ))}
    </Section>
  );
}

/** A payment verified after departure: waiting for Lakbay's decision, or decided, with each payment's cause. */
function LateReviews({ db, v }: { db: DbState; v: BookingView }) {
  const { waiting, decided } = latePaymentsForAdmin(db);
  const rows = [...waiting, ...decided].filter((r) => r.booking.id === v.booking.id);
  if (!rows.length) return null;
  return (
    <Section id="late-review" title="Late-payment review">
      {rows.map((r) => {
        const lr = r.payment.lateReview!;
        return (
          <li key={r.payment.id} className="px-4 py-3">
            <p className="font-semibold">
              {lr.reviewedAt ? { refund_per_policy: "Decided: refund per policy", refund_full: "Decided: full refund", no_refund: "Decided: no refund" }[lr.decision!] : "Waiting for Lakbay's decision"}
            </p>
            <ul className="mt-1 space-y-1">
              {r.review.items.map((it) => {
                const p = v.payments.find((x) => x.id === it.paymentId);
                return (
                  <li key={it.paymentId} className="text-sm text-ink-2 [overflow-wrap:anywhere]">
                    {p ? KIND_LABEL[p.kind] : "Payment"} <Money amount={it.amount} />: {it.causeText} {it.policyText}
                  </li>
                );
              })}
            </ul>
            {lr.reviewedAt ? (
              <p className="mt-1 text-sm text-ink-3 [overflow-wrap:anywhere]">
                Decided <When at={lr.reviewedAt} />. Note: {lr.note}
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-3">
                Decide it under{" "}
                <Link href="/admin/refunds" className="font-semibold text-harbor-ink underline">
                  Refunds
                </Link>
                .
              </p>
            )}
          </li>
        );
      })}
    </Section>
  );
}

function When({ at }: { at: string }) {
  return (
    <time dateTime={at} className="font-mono tabular">
      {formatDateTime(at)}
    </time>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-3">{term}</dt>
      <dd className="[overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Section({ id, title, summary, children }: { id: string; title: string; summary?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} id={id} className="mt-6">
      <h2 id={`${id}-title`} className="text-xl font-bold">
        {title}
      </h2>
      {summary ? <p className="mt-1 text-sm text-ink-2">{summary}</p> : null}
      <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">{children}</ul>
    </section>
  );
}
