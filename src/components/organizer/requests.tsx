"use client";

import { useState } from "react";
import { organizerRequests, repo, type RequestRow } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Chip } from "@/components/ui/chip";
import { BornOn, DateAnswerChip, OrganizerScreen, PageHead, ReasonDialog, errorText, useFlash, type OrgCtx } from "./kit";
import { dateChangeOpen } from "@/components/bookings/booking-progress";

/**
 * Booking requests, soonest hold expiry first. The first card is "Next up"
 * and carries the screen's one orange button; every other card's Approve is
 * outlined, so the queue reads top-down and nothing competes with it.
 */
export function OrganizerRequests() {
  return <OrganizerScreen title="Booking requests">{(ctx) => <Requests ctx={ctx} />}</OrganizerScreen>;
}

function Requests({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerRequests(ctx.db, ctx.user.id);
  const flash = useFlash();
  const [declining, setDeclining] = useState<RequestRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  const approve = (r: RequestRow) => {
    setError(null);
    try {
      repo.approveBooking({ bookingId: r.view.booking.id, organizerId: ctx.user.id });
      flash.show(
        <>
          Approved {r.view.booking.travelerNames[0]}&apos;s request for {r.view.trip.c.name}. Their 24-hour clock to pay has started.
        </>,
      );
    } catch (e) {
      setError({ id: r.view.booking.id, text: errorText(e) });
    }
  };

  return (
    <>
      <PageHead title="Booking requests">
        Each request holds its slots for 24 hours. Unanswered ones expire.
      </PageHead>
      {flash.node}

      {rows.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="No requests waiting"
          action={
            <ButtonLink href="/organizer/departures" variant="secondary">
              See your departures
            </ButtonLink>
          }
        />
      ) : (
        <ol aria-label={`${rows.length} ${rows.length === 1 ? "request" : "requests"}, soonest to expire first`} className="grid gap-4 xl:grid-cols-2 xl:items-start">
          {rows.map((r, i) => (
            <RequestCard
              key={r.view.booking.id}
              row={r}
              now={ctx.now}
              first={i === 0}
              error={error?.id === r.view.booking.id ? error.text : null}
              onApprove={() => approve(r)}
              onDecline={() => setDeclining(r)}
            />
          ))}
        </ol>
      )}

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

function RequestCard({
  row,
  now,
  first,
  error,
  onApprove,
  onDecline,
}: {
  row: RequestRow;
  now: Date;
  first: boolean;
  error: string | null;
  onApprove: () => void;
  onDecline: () => void;
}) {
  const { view: v } = row;
  const b = v.booking;
  const lead = b.travelerNames[0];
  const id = `rq-${b.id}`;
  return (
    <li
      aria-labelledby={id}
      className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}
    >
      {first ? (
        <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p>
      ) : null}
      <h2 id={id} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
        {lead}
        {b.seats > 1 ? <span className="font-sans font-medium text-ink-2"> + {b.seats - 1}</span> : null}
        <span className="block font-sans text-base font-medium text-ink-2">{v.trip.c.name}</span>
      </h2>
      <p className="font-mono text-sm tabular text-ink-3">{formatDateRange(v.trip.c.startDate, v.trip.c.endDate)}</p>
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

      {/* One line each, so Approve stays on a phone's first screen. The seat count is already in the joiner list. */}
      <dl className="mt-3 space-y-1 border-t border-line pt-3 text-[0.9375rem]">
        {(
          [
            ["Total", <Money key="t" amount={v.total} />],
            ["Plan", planLabel(v)],
            ["Slots left", <span key="l" className="font-mono tabular">{row.slotsLeft}</span>],
          ] as const
        ).map(([k, val]) => (
          <div key={k} className="flex gap-3">
            <dt className="w-20 flex-none text-ink-3">{k}</dt>
            <dd className="min-w-0 font-semibold">{val}</dd>
          </div>
        ))}
      </dl>

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="danger" icon="alert" title="Not approved">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 flex gap-2">
        <Button variant="primary" className="flex-1 sm:flex-none" onClick={onApprove} aria-describedby={`${id}-help`}>
          <Icon name="check" size={18} />
          Approve<span className="sr-only"> {lead}</span>
        </Button>
        <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onDecline} aria-haspopup="dialog">
          Decline<span className="sr-only"> {lead}</span>
        </Button>
      </div>
      <p id={`${id}-help`} className="mt-2 text-sm text-ink-3">
        Approving starts {lead}&apos;s 24-hour clock to pay Lakbay.
      </p>
    </li>
  );
}
