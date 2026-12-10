"use client";

import { useState } from "react";
import { organizerRequests, repo, type RequestRow } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Countdown } from "@/components/ui/countdown";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Chip } from "@/components/ui/chip";
import { DataTable, type Column } from "@/components/ui/data-table";
import { RecordDialog } from "@/components/ui/record-dialog";
import { useRecordView } from "@/lib/list";
import { BornOn, DateAnswerChip, OrganizerScreen, PageHead, ReasonDialog, errorText, useFlash, type OrgCtx } from "./kit";
import { dateChangeOpen } from "@/components/bookings/booking-progress";

/** Booking requests, soonest hold expiry first. A row opens the request; Approve and Decline live in it. */
export function OrganizerRequests() {
  return <OrganizerScreen title="Booking requests">{(ctx) => <Requests ctx={ctx} />}</OrganizerScreen>;
}

const rowId = (r: RequestRow) => r.view.booking.id;
const lead = (r: RequestRow) => r.view.booking.travelerNames[0];

function Requests({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerRequests(ctx.db, ctx.user.id);
  const flash = useFlash();
  const view = useRecordView(rows, rowId);
  const [declining, setDeclining] = useState<RequestRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  const open = (r: RequestRow) => {
    setError(null);
    view.show(r);
  };

  const approve = (r: RequestRow) => {
    setError(null);
    try {
      repo.approveBooking({ bookingId: r.view.booking.id, organizerId: ctx.user.id });
      view.close();
      flash.show(
        <>
          Approved {lead(r)}&apos;s request for {r.view.trip.c.name}. Their 24-hour clock to pay has started.
        </>,
      );
    } catch (e) {
      setError({ id: rowId(r), text: errorText(e) });
    }
  };

  const columns: Column<RequestRow>[] = [
    { id: "traveler", header: "Traveler", cell: (r) => lead(r) + (r.view.booking.seats > 1 ? ` + ${r.view.booking.seats - 1}` : ""), sort: true },
    { id: "trip", header: "Trip", cell: (r) => r.view.trip.c.name, sort: true, filter: true },
    { id: "seats", header: "Seats", cell: (r) => r.view.booking.seats, align: "right" },
    { id: "total", header: "Total", cell: (r) => <Money amount={r.view.total} />, align: "right", sort: true },
    {
      id: "deadline",
      header: "Answer by",
      cell: (r) => (r.view.holdDeadline ? formatDateTime(r.view.holdDeadline) : <DateAnswerChip />),
      sort: true,
    },
  ];

  const r = view.row;
  return (
    <>
      <PageHead title="Booking requests">
        Each request holds its slots for 24 hours. Unanswered ones expire.
      </PageHead>
      {flash.node}

      <DataTable
        label="Booking requests"
        noun="requests"
        rows={rows}
        rowId={rowId}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (x) => `${x.view.booking.travelerNames.join(" ")} ${x.view.trip.c.name}`,
          filterValue: { trip: (x) => x.view.trip.c.name },
          sortValue: { traveler: lead, trip: (x) => x.view.trip.c.name, total: (x) => x.view.total, deadline: (x) => x.view.holdDeadline ?? "~" },
          dateOf: (x) => x.view.booking.createdAt,
        }}
        dateLabel="Asked"
        needsAttention={() => true}
        actions={[
          { id: "approve", icon: "check", label: (x) => `Open ${lead(x)}'s request to approve` },
          { id: "view", icon: "eye", label: (x) => `View ${lead(x)}'s request` },
        ]}
        onOpen={open}
        empty={
          <EmptyState
            icon="inbox"
            title="No requests waiting"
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
          title={`${lead(r)}'s request`}
          facts={[
            ["Trip", r.view.trip.c.name],
            ["Dates", formatDateRange(r.view.trip.c.startDate, r.view.trip.c.endDate)],
            ["Total", <Money key="t" amount={r.view.total} />],
            ["Plan", planLabel(r.view)],
            ["Slots left", <span key="l" className="font-mono tabular">{r.slotsLeft}</span>],
          ]}
          actions={
            <>
              <Button
                variant="quiet"
                onClick={() => {
                  view.close();
                  setDeclining(r);
                }}
              >
                Decline<span className="sr-only"> {lead(r)}</span>
              </Button>
              <Button variant="primary" onClick={() => approve(r)} aria-describedby="rq-help">
                <Icon name="check" size={18} />
                Approve<span className="sr-only"> {lead(r)}</span>
              </Button>
            </>
          }
        >
          <RequestDetails row={r} now={ctx.now} error={error?.id === rowId(r) ? error.text : null} />
        </RecordDialog>
      ) : null}

      <ReasonDialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        title="Decline this request"
        description={declining ? `${declining.view.booking.travelerNames[0]} · ${declining.view.trip.c.name}` : undefined}
        label="Reason for declining"
        hint="Required. The joiner sees it on their booking."
        missingMessage="Give the joiner a reason."
        confirmLabel="Decline request"
        onConfirm={(reason) => {
          if (!declining) return;
          const r = declining;
          repo.declineBooking({ bookingId: r.view.booking.id, organizerId: ctx.user.id, reason });
          setDeclining(null);
          flash.show(
            <>
              Declined {r.view.booking.travelerNames[0]}&apos;s request. {r.view.booking.seats} {r.view.booking.seats === 1 ? "slot is" : "slots are"} open again.
            </>,
          );
        }}
      >
        {declining ? (
          <p>
            The {declining.view.booking.seats === 1 ? "held slot goes" : `${declining.view.booking.seats} held slots go`} back on sale right away. Nothing was paid, so
            there is nothing to refund.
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

function RequestDetails({ row, now, error }: { row: RequestRow; now: Date; error: string | null }) {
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
      {dateChangeOpen(v, now) ? (
        <p className="mt-2">
          <DateAnswerChip />
        </p>
      ) : null}

      {v.holdDeadline ? (
        <div className="mt-3 flex gap-2 rounded-md bg-paper-2 px-3 py-2 text-[0.9375rem]">
          <Icon name="clock" size={16} className="mt-1 flex-none text-ink-2" />
          <p>
            Answer within <Countdown to={v.holdDeadline} suffix="" showAbsolute={false} /> or it expires
            <span className="block text-sm text-ink-3">Deadline {formatDateTime(v.holdDeadline)}</span>
          </p>
        </div>
      ) : null}

      <div className="mt-3">
        <h3 className="text-sm font-semibold text-ink-3">
          {b.seats === 1 ? "Joiner" : `Joiners (${b.seats})`}
        </h3>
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

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="danger" icon="alert" title="Not approved">
            {error}
          </Notice>
        </div>
      ) : null}
      <p id="rq-help" className="mt-3 text-sm text-ink-3">
        Approving starts {b.travelerNames[0]}&apos;s 24-hour clock to pay Lakbay.
      </p>
    </div>
  );
}
