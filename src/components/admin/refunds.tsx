"use client";

import { PayMongoRefund, refundableQr } from "./paymongo-refund";
import Link from "next/link";
import { useState } from "react";
import { adminRefunds, latePaymentsForAdmin, refundSender, payMongoNeedsNoNumber, repo, type LatePaymentRow, type RefundRow, refundDueBy } from "@/lib/db/repo";
import { KIND_LABEL, METHOD } from "@/components/bookings/booking-labels";
import { Chip, StatusChip } from "@/components/ui/chip";
import { formatDate, formatDateTime, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { SelectField } from "@/components/ui/field";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { RefundSteps } from "@/components/bookings/refund-steps";
import { BlockedButton, Facts, PageHead, ReasonDialog, useFlash } from "@/components/organizer/kit";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/** Lakbay's side of refunds: the second approval, and sending the money while Lakbay still holds it. */
export function AdminRefunds() {
  return <AdminScreen title="Refunds">{(ctx) => <Refunds ctx={ctx} />}</AdminScreen>;
}

function Refunds({ ctx }: { ctx: AdminCtx }) {
  const { open, closed } = adminRefunds(ctx.db);
  const late = latePaymentsForAdmin(ctx.db);
  const [deciding, setDeciding] = useState<{ row: LatePaymentRow; decision: LateDecision } | null>(null);
  const flash = useFlash();
  const [sending, setSending] = useState<RefundRow | null>(null);
  const [byHand, setByHand] = useState(false);
  const [accountPick, setAccountPick] = useState("");
  const accounts = ctx.db.sendingAccounts ?? [];
  const accountId = accounts.some((a) => a.id === accountPick) ? accountPick : accounts[0]?.id;
  const [error] = useState<{ id: string; text: string } | null>(null);

  type Row = {
    id: string;
    who: string;
    trip: string;
    organizer: string;
    amount: number;
    date: string;
    /** Cash still to be sent: by when. */
    due?: string;
    status: string;
    myTurn: boolean;
    note: string;
    late?: LatePaymentRow;
    open?: RefundRow;
  };
  const base = (v: RefundRow["view"]) => ({ who: v.booking.travelerNames[0], trip: v.trip.c.name, organizer: v.trip.organizer.brand });
  const canSend = (r: RefundRow) => !!r.view.booking.refundGcash || payMongoNeedsNoNumber(r.view.payments, r.view.refunds);
  // Late payments first, then open refunds, then everything closed.
  const rows: Row[] = [
    ...late.waiting.map((r): Row => ({
      ...base(r.view),
      id: `late-${r.payment.id}`,
      amount: r.review.items.reduce((n, it) => n + it.amount, 0),
      date: r.review.items[0].submittedAt,
      status: "Late payment to review",
      myTurn: true,
      note: r.review.causeText,
      late: r,
    })),
    ...open.map((r): Row => {
      const mine = refundSender(r.view.booking) === "admin";
      return {
        ...base(r.view),
        id: r.refund.id,
        amount: r.refund.amount,
        date: r.refund.requestedAt,
        due: refundDueBy(r.refund),
        status: mine ? (canSend(r) ? "To send" : "Waiting for GCash number") : "Organizer sends",
        myTurn: mine && canSend(r),
        note: r.refund.reason,
        open: r,
      };
    }),
    ...late.decided.map((r): Row => ({
      ...base(r.view),
      id: `late-${r.payment.id}`,
      amount: r.payment.amount,
      date: r.payment.submittedAt,
      status: "Closed",
      myTurn: false,
      note: `Late payment, ${LATE_WORDS[r.payment.lateReview!.decision!].toLowerCase()}: ${r.payment.lateReview!.note}`,
    })),
    ...closed.map(({ refund: rf, view: v }): Row => ({
      ...base(v),
      id: rf.id,
      amount: rf.amount,
      date: rf.requestedAt,
      status: rf.status === "recorded" ? "Sent" : rf.status === "credited" ? "Taken as credit" : "Closed",
      myTurn: false,
      note: rf.status === "recorded" ? `Sent, reference ${rf.reference ?? "not given"}` : rf.status === "credited" ? "The traveler took it as Lakbay credit." : rf.decisionNote ?? "",
    })),
  ];

  const columns: Column<Row>[] = [
    { id: "traveler", header: "Traveler", cell: (r) => r.who, sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.trip, sort: true, filter: true },
    { id: "amount", header: "Amount", cell: (r) => <Money amount={r.amount} />, align: "right", sort: true },
    { id: "date", header: "Date", cell: (r) => formatDateTime(r.date), sort: true },
    { id: "due", header: "Send by", cell: (r) => (r.due ? formatDate(r.due) : "") },
    {
      id: "status",
      header: "Status",
      filter: true,
      cell: (r) => (
        <Chip tone={r.myTurn ? "accent" : r.status === "Sent" ? "ok" : r.status === "Rejected" ? "danger" : "info"} icon={r.myTurn ? "arrow-right" : r.status === "Sent" ? "check" : r.status === "Rejected" ? "x" : "clock"}>
          {r.status}
        </Chip>
      ),
    },
  ];

  const openCard = (r: RefundRow) => {
    const { refund: rf, view: v } = r;
    const b = v.booking;
    const lead = b.travelerNames[0];
    const mine = refundSender(b) === "admin";
    return (
                <li key={rf.id} aria-labelledby={`ar-${rf.id}`} className={"rounded-lg border border-line bg-card p-4"}>
                  <h3 id={`ar-${rf.id}`} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
                    {lead}
                    <span className="block font-sans text-base font-medium text-ink-2">
                      {v.trip.c.name} with {v.trip.organizer.brand}
                    </span>
                  </h3>
                  <RefundSteps refund={rf} className="mt-3" />
                  <Facts
                    className="mt-3"
                    items={[
                      ["Paid and verified", <Money key="p" amount={r.paid} />],
                      ["Refund", <Money key="a" amount={rf.amount} />],
                      ["Refund GCash", <span key="g" className="font-mono tabular">{b.refundGcash ?? "Not given yet"}</span>],
                      [rf.origin === "admin" ? "Decided" : "Requested", <span key="r" className="text-sm tabular">{formatDateTime(rf.requestedAt)}</span>],
                    ]}
                  />
                  <p className="mt-3 text-ink-2 [overflow-wrap:anywhere]">
                    {rf.origin === "admin" ? (
                      <>
                        <span className="font-semibold text-ink">Decided by Lakbay after a payment review:</span> {rf.decisionNote ?? rf.reason}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-ink">Reason:</span> {rf.reason}
                      </>
                    )}
                  </p>
                  {rf.fundCredit ? <p className="mt-2 text-sm text-ink-2"><Money amount={rf.fundCredit} /> more goes back to their Lakbay credit when this is done.</p> : null}
                  {error?.id === rf.id ? (
                    <div role="alert" className="mt-3">
                      <Notice tone="danger" icon="alert" title="Not saved">
                        {error.text}
                      </Notice>
                    </div>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {mine && !canSend(r) ? (
                      <p className="text-sm text-ink-2">Waiting for {lead} to take it as Lakbay credit or add a GCash number for cash.</p>
                    ) : mine ? (
                      <Button variant={"primary"} onClick={() => { setByHand(false); setSending(r); }} aria-haspopup="dialog">
                        <Icon name="refund" size={18} />
                        Process refund<span className="sr-only"> for {lead}</span>
                      </Button>
                    ) : (
                      <p className="text-sm text-ink-2">
                        {v.trip.organizer.brand} was already paid out and sends this one. If they don&apos;t, suspend them under Organizers.
                      </p>
                    )}
                  </div>
                </li>
    );
  };

  const qrIds = sending ? refundableQr(sending.view.payments, sending.view.refunds) : [];
  const viaPayMongo = qrIds.length > 0 && !byHand;
  const refundBody = sending ? (
    <>
      <Facts
        items={[
          ["GCash number", <span key="g" className="font-mono tabular">{sending.view.booking.refundGcash ?? "Not given yet"}</span>],
          ["Amount", <Money key="a" amount={sending.refund.amount} />],
        ]}
      />
      {accounts.length ? (
        <SelectField label="Send from" value={accountId ?? ""} onChange={(e) => setAccountPick(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} (GCash {a.number})
            </option>
          ))}
        </SelectField>
      ) : (
        <p className="text-sm text-ink-2">
          No sending account yet. Adding one on <Link href="/admin/billing" className="font-semibold underline">Billing</Link> is optional but recommended. You can still record this refund without one.
        </p>
      )}
      <p>{sending.refund.keepsBooking ? "Only the extra goes back. The booking stays." : "Recording cancels the booking if it is still active."}</p>
    </>
  ) : null;

  return (
    <>
      <p className="mb-2 text-sm font-semibold text-ink-2">Test mode: no real money moves</p>
      <PageHead title="Refunds">
        Every refund here is owed back, with no approval step. While Lakbay holds the money you send it to the traveler&apos;s GCash and record the reference; after release the organizer does.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Refunds"
        noun="refunds"
        rows={rows}
        rowId={(r) => r.id}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (r) => `${r.who} ${r.trip} ${r.organizer} ${r.note}`,
          filterValue: { trip: (r) => r.trip, status: (r) => r.status },
          sortValue: { traveler: (r) => r.who, trip: (r) => r.trip, amount: (r) => r.amount, date: (r) => r.date },
          dateOf: (r) => r.date,
        }}
        needsAttention={(r) => r.myTurn}
        actions={[
          { id: "decide", icon: "check", label: (r) => `Open ${r.who}'s refund to decide`, show: (r) => r.myTurn },
          { id: "view", icon: "eye", label: (r) => `View ${r.who}'s refund` },
        ]}
        empty={
          <EmptyState icon="refund" title="No refunds waiting">
            <p>Money owed back to travelers appears here.</p>
          </EmptyState>
        }
        titleOf={(r) => `${r.who}'s refund`}
        render={(r) =>
          r.late ? (
            <ol>
              <LateCard row={r.late} first onDecide={(decision) => setDeciding({ row: r.late!, decision })} />
            </ol>
          ) : r.open ? (
            <ol>{openCard(r.open)}</ol>
          ) : (
            <div>
              <p className="font-semibold">
                {r.trip} with {r.organizer}
              </p>
              <p className="mt-1">
                <Money amount={r.amount} />
              </p>
              <p className="mt-2 text-ink-2 [overflow-wrap:anywhere]">{r.note}</p>
            </div>
          )
        }
      />

      <ReasonDialog
        open={deciding !== null}
        onClose={() => setDeciding(null)}
        title={deciding ? { refund_per_policy: "Refund per the agency's policy", refund_full: "Refund everything paid", no_refund: "No refund for this late payment" }[deciding.decision] : ""}
        description={deciding ? `${deciding.row.view.booking.travelerNames[0]} · ${deciding.row.view.trip.c.name}` : undefined}
        label="Your note"
        hint="Required. The traveler sees it."
        missingMessage="Write a note for the traveler about this decision."
        confirmLabel={deciding ? LATE_WORDS[deciding.decision] : "No refund"}
        confirmIcon={deciding?.decision === "no_refund" ? "x" : "refund"}
        confirmVariant={deciding?.decision === "no_refund" ? "danger" : "primary"}
        onConfirm={(note) => {
          if (!deciding) return;
          const { row, decision } = deciding;
          repo.decideLatePayment({ paymentId: row.payment.id, adminId: ctx.user.id, decision, note });
          flash.show(<>{{ refund_per_policy: "Refund approved per policy", refund_full: "Full refund approved", no_refund: "No refund" }[decision]} for {row.view.booking.travelerNames[0]}. They can see your note.</>);
          setDeciding(null);
        }}
      >
        {deciding ? (
          <>
            <p>
              {deciding.decision === "refund_per_policy"
                ? deciding.row.review.policyText
                : deciding.decision === "refund_full"
                  ? "Everything paid goes back with no fee. Choose this only when the traveler could not join because Lakbay checked the payment late."
                  : "Nothing is refunded in cash. The money paid goes to the agency at payout, as usual."}
            </p>
            {closingWords(deciding.row) ? <p>{closingWords(deciding.row)}</p> : null}
          </>
        ) : null}
      </ReasonDialog>

      <ReasonDialog
        open={sending !== null && !viaPayMongo}
        onClose={() => setSending(null)}
        title="Process refund"
        description={sending ? `${formatPeso(sending.refund.amount)} to ${sending.view.booking.travelerNames[0]}` : undefined}
        label="Reference number"
        hint="From the GCash transfer you made."
        missingMessage="Enter the reference number of the money you sent."
        confirmLabel="Record refund sent"
        confirmIcon="refund"
        confirmVariant="primary"
        onConfirm={(reference) => {
          if (!sending) return;
          repo.recordRefund({ refundId: sending.refund.id, actorId: ctx.user.id, reference, accountId });
          flash.show(<>Recorded the refund to {sending.view.booking.travelerNames[0]}.</>);
          setSending(null);
        }}
      >
        {refundBody}
        {sending && qrIds.length ? (
          <Notice tone="warn" icon="alert" title="Recording by hand">
            Nothing is sent through PayMongo. The traveler is marked as paid back, so only record this after you sent the money yourself.
          </Notice>
        ) : (
          <p className="font-semibold">Send the money yourself, then enter the reference number below.</p>
        )}
      </ReasonDialog>

      <Sheet
        open={sending !== null && viaPayMongo}
        onClose={() => {
          // Switching to manual entry also fires the QR dialog's native close event.
          if (viaPayMongo) setSending(null);
        }}
        title="Process refund"
        description={sending ? `${formatPeso(sending.refund.amount)} to ${sending.view.booking.travelerNames[0]}` : undefined}
      >
        <div className="space-y-4 text-ink-2">
          {refundBody}
          {sending ? (
            <PayMongoRefund
              intentIds={qrIds}
              test={sending.view.payments.some((p) => p.method === "qr" && p.test)}
              onDone={(reference, claimLinks) => {
                repo.recordRefund({ refundId: sending.refund.id, actorId: ctx.user.id, reference, claimLinks, payMongo: true, accountId });
                flash.show(
                  <>
                    {reference.startsWith("TEST-") ? "Refund simulated for" : "PayMongo is refunding"} {sending.view.booking.travelerNames[0]}.
                  </>,
                );
                setSending(null);
              }}
            />
          ) : null}
          <button type="button" className="text-sm font-semibold underline" onClick={() => setByHand(true)}>
            PayMongo could not send it? Record it as sent by hand
          </button>
        </div>
      </Sheet>
    </>
  );
}

type LateDecision = "refund_per_policy" | "refund_full" | "no_refund";
const LATE_WORDS: Record<LateDecision, string> = { refund_per_policy: "Refund per policy", refund_full: "Refund in full", no_refund: "No refund" };

/** One payment (or the payments reviewed together on one booking) waiting for Lakbay's decision. */
function LateCard({ row, first, onDecide }: { row: LatePaymentRow; first: boolean; onDecide: (d: LateDecision) => void }) {
  const { view: v, review } = row;
  const b = v.booking;
  const lead = b.travelerNames[0];
  const eligible = review.policy.kind === "eligible";
  const id = `lp-${row.payment.id}`;
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={id} className="min-w-0 text-lg font-bold leading-snug [overflow-wrap:anywhere]">
          {lead}
          <span className="block font-sans text-base font-medium text-ink-2">
            {v.trip.c.name} with {v.trip.organizer.brand}
          </span>
        </h3>
        <StatusChip kind="booking" status={b.status} />
      </div>

      <ul className="mt-3 space-y-3">
        {review.items.map((it) => {
          const p = v.payments.find((x) => x.id === it.paymentId);
          return (
            <li key={it.paymentId} className="rounded-md border border-line bg-paper px-3.5 py-3">
              <Facts
                items={[
                  ["Payment", p ? KIND_LABEL[p.kind] : "Payment"],
                  ["Amount", <Money key="a" amount={it.amount} />],
                  ["Method", p ? METHOD[p.method] : ""],
                  ["Reference", <span key="r" className="font-mono tabular">{p?.referenceNumber ?? "not given"}</span>],
                  ["Submitted", <span key="s" className="text-sm tabular">{formatDateTime(it.submittedAt)}</span>],
                  ["Verified", <span key="v" className="text-sm tabular">{formatDateTime(it.verifiedAt)}</span>],
                ]}
              />
              {review.items.length > 1 ? (
                <p className="mt-2 text-sm text-ink-2">
                  {it.causeText} {it.policyText}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-ink-2 [overflow-wrap:anywhere]">
        <span className="font-semibold text-ink">Why it is late:</span> {review.causeText}
      </p>
      <p className="mt-2 text-ink-2 [overflow-wrap:anywhere]">
        <span className="font-semibold text-ink">Agency refund policy:</span> {review.policyText}
      </p>

      {closingWords(row) ? <p className="mt-2 text-ink-2 [overflow-wrap:anywhere]">{closingWords(row)}</p> : null}

      <div className="mt-4 flex flex-wrap items-start gap-2">
        {eligible ? (
          <Button variant={first ? "primary" : "secondary"} onClick={() => onDecide("refund_per_policy")} aria-haspopup="dialog">
            <Icon name="refund" size={18} />
            Refund per policy<span className="sr-only"> for {lead}</span>
          </Button>
        ) : (
          <BlockedButton variant="secondary" reason="The policy gives no refund here, so Refund per policy is not available.">
            <Icon name="refund" size={18} />
            Refund per policy<span className="sr-only"> for {lead}</span>
          </BlockedButton>
        )}
        {review.items.some((it) => it.cause === "lakbay_late") ? (
          <Button variant={first && !eligible ? "primary" : "secondary"} onClick={() => onDecide("refund_full")} aria-haspopup="dialog">
            <Icon name="refund" size={18} />
            Refund in full<span className="sr-only"> for {lead}</span>
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => onDecide("no_refund")} aria-haspopup="dialog">
          No refund<span className="sr-only"> for {lead}</span>
        </Button>
      </div>
    </li>
  );
}

/** What either decision does to a booking that was still awaiting payment: it closes, and Lakbay credit goes back to the traveler. */
function closingWords(row: LatePaymentRow): string | null {
  const v = row.view;
  if (v.booking.status !== "awaiting_payment") return null;
  const fund = v.payments.filter((p) => p.method === "fund" && p.status === "verified").reduce((n, p) => n + p.amount, 0);
  return `This booking is still awaiting payment, so either decision closes it.${fund > 0 ? ` The ${formatPeso(fund)} of Lakbay credit used on it goes back to the traveler's Lakbay credit, not as cash.` : ""}`;
}
