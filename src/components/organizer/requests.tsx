"use client";

import { useState } from "react";
import { organizerRequests, repo, type RequestRow } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatDateTime, formatPeso } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money } from "@/components/ui/surface";
import { Chip } from "@/components/ui/chip";
import { DataTable, type Column } from "@/components/ui/data-table";
import { RecordDialog } from "@/components/ui/record-dialog";
import { useRecordView } from "@/lib/list";
import { BlockedButton, BornOn, OrganizerScreen, PageHead, ReasonDialog, useFlash, type OrgCtx } from "./kit";
import { SwapReview } from "./swap-review";

/**
 * What joiners' bookings need from the organizer: joiner changes to answer and overdue balances.
 * Bookings themselves need no approval: a new booking only waits for its payment.
 */
export function OrganizerRequests() {
  return <OrganizerScreen title="Joiner requests">{(ctx) => <Requests ctx={ctx} />}</OrganizerScreen>;
}

const rowId = (r: RequestRow) => r.view.booking.id;
const lead = (r: RequestRow) => r.view.booking.travelerNames[0];
const what = (r: RequestRow) => (r.kind === "swap" ? "Joiner change" : "Overdue balance");

function Requests({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerRequests(ctx.db, ctx.user.id);
  const flash = useFlash();
  const view = useRecordView(rows, rowId);
  const [cancelling, setCancelling] = useState<RequestRow | null>(null);

  const columns: Column<RequestRow>[] = [
    { id: "traveler", header: "Traveler", cell: (r) => lead(r) + (r.view.booking.seats > 1 ? ` + ${r.view.booking.seats - 1}` : ""), sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.view.trip.c.name, sort: true, filter: true },
    {
      id: "kind",
      header: "Needs",
      filter: true,
      cell: (r) => (
        <Chip tone={r.kind === "swap" ? "accent" : "danger"} icon={r.kind === "swap" ? "users" : "alert"}>
          {what(r)}
        </Chip>
      ),
    },
    { id: "remaining", header: "Remaining", cell: (r) => <Money amount={r.view.remaining} />, align: "right", sort: true },
  ];

  const r = view.row;
  return (
    <>
      <PageHead title="Joiner requests">
        Joiner changes to answer and overdue balances. New bookings need no approval: they are confirmed once paid.
      </PageHead>
      {flash.node}

      <DataTable
        label="Joiner requests"
        noun="requests"
        rows={rows}
        rowId={rowId}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (x) => `${x.view.booking.travelerNames.join(" ")} ${x.view.trip.c.name}`,
          filterValue: { trip: (x) => x.view.trip.c.name, kind: what },
          sortValue: { traveler: lead, trip: (x) => x.view.trip.c.name, remaining: (x) => x.view.remaining },
          dateOf: (x) => x.view.booking.createdAt,
        }}
        dateLabel="Booked"
        needsAttention={() => true}
        actions={[{ id: "view", icon: "eye", label: (x) => `Open ${lead(x)}'s ${what(x).toLowerCase()}` }]}
        onOpen={(x) => view.show(x)}
        empty={
          <EmptyState
            icon="inbox"
            title="Nothing waiting for you"
            action={
              <ButtonLink href="/organizer/departures" variant="secondary">
                See your departures
              </ButtonLink>
            }
          />
        }
      />

      {r ? (
        <RecordDialog
          open={view.open}
          onClose={view.close}
          title={`${lead(r)}: ${what(r).toLowerCase()}`}
          facts={[
            ["Trip", r.view.trip.c.name],
            ["Dates", formatDateRange(r.view.trip.c.startDate, r.view.trip.c.endDate)],
            ["Paid", <Money key="p" amount={r.view.paid} />],
            ["Remaining", <Money key="r" amount={r.view.remaining} />],
          ]}
          actions={
            <ButtonLink href={`/organizer/departures/${r.view.trip.pkg.id}`} variant="secondary">
              Open the departure
            </ButtonLink>
          }
        >
          <RequestDetails
            row={r}
            organizerId={ctx.user.id}
            onCancelOverdue={() => {
              view.close();
              setCancelling(r);
            }}
          />
        </RecordDialog>
      ) : null}

      <ReasonDialog
        open={cancelling !== null}
        onClose={() => setCancelling(null)}
        title="Cancel for overdue balance"
        description={cancelling ? cancelling.view.booking.travelerNames.join(", ") : undefined}
        label="Reason"
        hint="Required. The joiner sees it on their booking."
        missingMessage="Give the joiner a reason."
        confirmLabel="Cancel booking"
        confirmIcon="ban"
        onConfirm={(reason) => {
          if (!cancelling) return;
          const j = cancelling;
          repo.cancelOverdueBooking({ bookingId: j.view.booking.id, organizerId: ctx.user.id, reason });
          setCancelling(null);
          flash.show(
            <>
              Cancelled {lead(j)}&apos;s booking.
              {j.view.paid > 0 ? ` The ${formatPeso(j.view.paid)} already paid is now a refund request in Refunds.` : ""}
            </>,
          );
        }}
      >
        {cancelling ? (
          <p>
            The whole booking ({cancelling.view.booking.seats} {cancelling.view.booking.seats === 1 ? "seat" : "seats"}) is cancelled and the slots are released.
          </p>
        ) : null}
      </ReasonDialog>
    </>
  );
}

export function planLabel(r: { booking: { plan: string; balanceDueDate: string }; down: number }) {
  return r.booking.plan === "full" ? (
    "Pay in full"
  ) : (
    <>
      <Money amount={r.down} /> down, balance by {formatDate(r.booking.balanceDueDate, { month: "short", day: "numeric" })}
    </>
  );
}

function RequestDetails({ row, organizerId, onCancelOverdue }: { row: RequestRow; organizerId: string; onCancelOverdue: () => void }) {
  const { view: v } = row;
  const b = v.booking;
  return (
    <div>
      {row.samePerson ? (
        <p className="mt-2">
          <Chip tone="neutral" icon="user">
            Same person: also booked this trip
          </Chip>
        </p>
      ) : null}

      <div className="mt-3">
        <h3 className="text-sm font-semibold text-ink-3">{b.seats === 1 ? "Joiner" : `Joiners (${b.seats})`}</h3>
        <ol className="mt-1 space-y-0.5">
          {b.travelerNames.map((n, i) => (
            <li key={`${n}-${i}`} className="flex items-start gap-x-2">
              <Icon name="user" size={16} className="mt-1 flex-none text-ink-3" />
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="min-w-0 [overflow-wrap:anywhere]">{n}</span>
                {i === 0 ? <span className="text-sm text-ink-3">booked</span> : null}
                <BornOn date={b.travelerBirthdates?.[i]} />
              </span>
            </li>
          ))}
        </ol>
      </div>

      {row.kind === "swap" ? <SwapReview v={v} organizerId={organizerId} /> : null}

      {row.kind === "overdue" && v.graceEndsAt ? (
        <div className="mt-4 rounded-md border border-danger/25 bg-danger-wash/60 p-3">
          <p className="text-sm text-ink">
            <strong>Overdue.</strong> The balance was due {formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}. Both of you were notified. Grace period
            ends <span className="font-mono tabular font-semibold">{formatDateTime(v.graceEndsAt)}</span>.
          </p>
          {v.organizerMayCancelOverdue ? (
            <Button variant="danger" size="sm" className="mt-3 max-sm:w-full" onClick={onCancelOverdue} aria-haspopup="dialog">
              <Icon name="ban" size={16} />
              Cancel for overdue balance
            </Button>
          ) : (
            <BlockedButton
              variant="danger"
              size="sm"
              className="mt-3"
              reason={<>Available after the grace period ends, {formatDateTime(v.graceEndsAt)}. A week before departure Lakbay cancels it by itself.</>}
            >
              <Icon name="ban" size={16} />
              Cancel for overdue balance
            </BlockedButton>
          )}
        </div>
      ) : null}
    </div>
  );
}
