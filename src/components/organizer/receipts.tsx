"use client";

import { organizerCheckedReceipts, organizerReceipts, type PaymentKind, type ReceiptRow } from "@/lib/db/repo";
import { useRecordView } from "@/lib/list";
import { formatDateTime } from "@/lib/format";
import { METHOD } from "@/components/bookings/booking-labels";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DataTable, type Column } from "@/components/ui/data-table";
import { RecordDialog } from "@/components/ui/record-dialog";
import { EmptyState, Money } from "@/components/ui/surface";
import { MoneyOutsideNote, OrganizerScreen, PageHead, type OrgCtx } from "./kit";

const KIND: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };
const STATUS = { submitted: "Waiting", verified: "Verified", rejected: "Sent back" } as const;

/** Read only: Lakbay checks receipts. The organizer sees which of their joiners are waiting. */
export function OrganizerReceipts() {
  return <OrganizerScreen title="Receipts">{(ctx) => <Receipts ctx={ctx} />}</OrganizerScreen>;
}

const rowId = (r: ReceiptRow) => r.payment.id;
const lead = (r: ReceiptRow) => r.view.booking.travelerNames[0];

function StatusChip({ status }: { status: ReceiptRow["payment"]["status"] }) {
  return (
    <Chip tone={status === "verified" ? "ok" : status === "rejected" ? "danger" : "warn"} icon={status === "verified" ? "check" : status === "rejected" ? "x" : "clock"}>
      {STATUS[status]}
    </Chip>
  );
}

function Receipts({ ctx }: { ctx: OrgCtx }) {
  const rows = [...organizerReceipts(ctx.db, ctx.user.id), ...organizerCheckedReceipts(ctx.db, ctx.user.id, Number.POSITIVE_INFINITY)];
  const view = useRecordView(rows, rowId);
  const columns: Column<ReceiptRow>[] = [
    { id: "traveler", header: "Traveler", cell: lead, sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.view.trip.c.name, sort: true, filter: true },
    { id: "method", header: "Method", cell: (r) => METHOD[r.payment.method], filter: true },
    { id: "uploaded", header: "Uploaded", cell: (r) => formatDateTime(r.payment.submittedAt), sort: true },
    { id: "amount", header: "Amount", cell: (r) => <Money amount={r.payment.amount} />, align: "right", sort: true },
    { id: "status", header: "Status", cell: (r) => <StatusChip status={r.payment.status} />, filter: true },
  ];
  const r = view.row;
  return (
    <>
      <PageHead title="Receipts">Travelers pay Lakbay, and Lakbay checks each receipt. You are told when a booking is confirmed.</PageHead>
      <DataTable
        label="Receipts"
        noun="receipts"
        rows={rows}
        rowId={rowId}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (x) => `${x.view.booking.travelerNames.join(" ")} ${x.view.trip.c.name} ${x.payment.referenceNumber ?? ""}`,
          filterValue: { trip: (x) => x.view.trip.c.name, method: (x) => METHOD[x.payment.method], status: (x) => STATUS[x.payment.status] },
          sortValue: { traveler: lead, trip: (x) => x.view.trip.c.name, uploaded: (x) => x.payment.submittedAt, amount: (x) => x.payment.amount },
          dateOf: (x) => x.payment.submittedAt,
        }}
        dateLabel="Uploaded"
        needsAttention={(x) => x.payment.status === "submitted"}
        actions={[{ id: "view", icon: "eye", label: (x) => `View ${lead(x)}'s receipt` }]}
        onOpen={view.show}
        empty={
          <EmptyState
            icon="receipt"
            title="No receipts waiting"
            action={
              <ButtonLink href="/organizer/departures" variant="secondary">
                See your departures
              </ButtonLink>
            }
          >
            <p>Receipts your joiners upload show here until Lakbay checks them.</p>
          </EmptyState>
        }
      />
      {r ? (
        <RecordDialog
          open={view.open}
          onClose={view.close}
          title={`${lead(r)}'s receipt`}
          facts={[
            ["Trip", r.view.trip.c.name],
            ["Payment", KIND[r.payment.kind]],
            ["Method", METHOD[r.payment.method]],
            ["Reference", r.payment.referenceNumber ?? "None"],
            ["Amount", <Money key="a" amount={r.payment.amount} />],
            ["Uploaded", formatDateTime(r.payment.submittedAt)],
            ["Status", <StatusChip key="s" status={r.payment.status} />],
            ...(r.payment.rejectReason && r.payment.status === "rejected" ? [["Reason", r.payment.rejectReason] as [string, string]] : []),
          ]}
          actions={
            <ButtonLink href={`/organizer/departures/${r.view.booking.packageId}`} variant="secondary">
              Open the trip
            </ButtonLink>
          }
        />
      ) : null}
      <div className="mt-6">
        <MoneyOutsideNote />
      </div>
    </>
  );
}
