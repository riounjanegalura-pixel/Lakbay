"use client";

import Link from "next/link";
import { useState, useId } from "react";
import {
  bookingView,
  canReschedule,
  MIN_ALERT_DAYS,
  daysUntil,
  departureJoiners,
  minimumStatus,
  organizerPackages,
  repo,
  type BookingView,
  type Joiner,
  type PackageRow,
} from "@/lib/db/repo";
import { formatDate, formatDateRange, formatDateTime, formatPeso } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { BackTo } from "@/components/bookings/booking-frame";
import { JourneyMeter, WaitingChip, dateChangeOpen, gaveUpSeat, organizerJourneyOf } from "@/components/bookings/booking-progress";
import { BlockedButton, BornOn, DateAnswerChip, Facts, MoneyOutsideNote, OrganizerScreen, PackageChips, PageHead, ReasonDialog, SlotsMeter, ViabilityChip, manilaToday, useFlash, type OrgCtx } from "./kit";
import { RefundStateChip } from "./refunds";
import { DepartureGroupChat } from "./group-chat";
import { SwapReview } from "./swap-review";

/* ── List ───────────────────────────────────────────────────────────────── */

export function OrganizerDepartures() {
  return <OrganizerScreen title="Departures">{(ctx) => <Departures ctx={ctx} />}</OrganizerScreen>;
}

function Departures({ ctx }: { ctx: OrgCtx }) {
  const today = manilaToday(ctx.now);
  const rows = organizerPackages(ctx.db, ctx.user.id)
    .filter((r) => r.pkg.status === "published" || r.pkg.status === "cancelled")
    .sort((a, b) => a.pkg.content.startDate.localeCompare(b.pkg.content.startDate));
  const upcoming = rows.filter((r) => r.pkg.status === "published" && r.pkg.content.endDate >= today);
  // Most recent first: that is the one still being wrapped up.
  const past = rows.filter((r) => r.pkg.status === "published" && r.pkg.content.endDate < today).reverse();
  const cancelled = rows.filter((r) => r.pkg.status === "cancelled");

  return (
    <>
      <PageHead title="Departures">Open a trip to see who is going and what they have paid.</PageHead>
      {rows.length === 0 ? (
        <EmptyState
          icon="departures"
          title="No departures yet"
          action={
            <ButtonLink href="/organizer/packages" variant="secondary">
              Packages
            </ButtonLink>
          }
        >
          <p>A package becomes a departure once the admin approves it.</p>
        </EmptyState>
      ) : (
        <div className="space-y-10">
          <DepartureGroup title="Upcoming" rows={upcoming} ctx={ctx} empty="No upcoming departures." />
          {past.length ? <DepartureGroup title="Past" rows={past} ctx={ctx} empty="" /> : null}
          {cancelled.length ? <DepartureGroup title="Cancelled" rows={cancelled} ctx={ctx} empty="" /> : null}
        </div>
      )}
    </>
  );
}

function DepartureGroup({ title, rows, ctx, empty }: { title: string; rows: PackageRow[]; ctx: OrgCtx; empty: string }) {
  const id = `dg-${title.toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-xl font-bold">
        {title} <span className="font-mono text-base font-semibold tabular text-ink-3">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-ink-3">{empty}</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => {
            const joiners = departureJoiners(ctx.db, r.pkg.id);
            const overdue = joiners.filter((j) => j.view.overdue).length;
            const seats = joiners.reduce((n, j) => n + j.view.booking.seats, 0);
            const swaps = joiners.filter((j) => j.view.booking.swap && j.view.booking.status === "confirmed").length;
            return (
              <li key={r.pkg.id} className="card-click rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <h3 className="min-w-0 flex-[1_1_14rem] text-lg font-bold leading-snug [overflow-wrap:anywhere]">
                    <Link href={`/organizer/departures/${r.pkg.id}`} className="card-link no-underline">
                      {r.pkg.content.name}
                    </Link>
                  </h3>
                  {r.pkg.status === "cancelled" ? <PackageChips pkg={r.pkg} /> : null}
                </div>
                <p className="mt-0.5 font-mono text-sm tabular text-ink-3">
                  {formatDateRange(r.pkg.content.startDate, r.pkg.content.endDate)}
                  {title === "Upcoming" ? <span className="font-sans font-semibold text-ink-2"> · {leaving(r.pkg.content.startDate, ctx.now)}</span> : null}
                </p>
                {r.pkg.status === "published" ? (
                  <>
                    <SlotsMeter taken={r.taken} total={r.pkg.content.totalSlots} className="mt-3" />
                    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink-2">
                      <span>
                        {joiners.length ? (
                          <>
                            <span className="font-mono tabular font-semibold text-ink">{joiners.length}</span> {joiners.length === 1 ? "booking" : "bookings"},{" "}
                            <span className="font-mono tabular">{seats}</span> {seats === 1 ? "joiner" : "joiners"}
                          </>
                        ) : (
                          "No bookings yet"
                        )}
                      </span>
                      {r.pkg.content.endDate >= manilaToday(ctx.now) ? <ViabilityChip status={minimumStatus(r.pkg, ctx.db.bookings, ctx.db.payments)} /> : null}
                      {r.pendingRequests > 0 ? (
                        <Chip tone="accent" icon="inbox">
                          {r.pendingRequests} pending
                        </Chip>
                      ) : null}
                      {swaps > 0 ? (
                        <Chip tone="accent" icon="users">
                          {swaps} joiner {swaps === 1 ? "change" : "changes"} to review
                        </Chip>
                      ) : null}
                      {overdue > 0 ? (
                        <Chip tone="danger" icon="alert">
                          {overdue} overdue
                        </Chip>
                      ) : null}
                    </p>
                    {joiners.length ? (
                      <ButtonLink href={`/organizer/departures/${r.pkg.id}/manifest`} variant="quiet" size="sm" className="relative z-[1] mt-2 -ml-2">
                        <Icon name="users" size={16} />
                        Passenger list<span className="sr-only"> for {r.pkg.content.name}</span>
                      </ButtonLink>
                    ) : null}
                  </>
                ) : r.pkg.cancelReason ? (
                  <p className="mt-2 text-sm text-ink-2">Reason: {r.pkg.cancelReason}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function leaving(startDate: string, now: Date): string {
  const days = daysUntil(startDate, now);
  if (days < 0) return "On the trip now";
  if (days === 0) return "Leaves today";
  return days === 1 ? "Leaves tomorrow" : `Leaves in ${days} days`;
}

/* ── Detail ─────────────────────────────────────────────────────────────── */

export function DepartureDetail({ id }: { id: string }) {
  return <OrganizerScreen title="Departure">{(ctx) => <Detail ctx={ctx} id={id} />}</OrganizerScreen>;
}

function Detail({ ctx, id }: { ctx: OrgCtx; id: string }) {
  const flash = useFlash();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [overdueFor, setOverdueFor] = useState<Joiner | null>(null);
  const row = organizerPackages(ctx.db, ctx.user.id).find((r) => r.pkg.id === id);

  if (!row || (row.pkg.status !== "published" && row.pkg.status !== "cancelled")) {
    return (
      <>
        <BackTo href="/organizer/departures" label="Departures" />
        <EmptyState
          as="h1"
          icon="departures"
          title={row ? "Not a departure yet" : "Departure not found"}
          action={
            row ? (
              <ButtonLink href={`/organizer/packages/${row.pkg.id}`} variant="secondary">
                Open the package
              </ButtonLink>
            ) : undefined
          }
        >
          <p>{row ? "This package isn't published, so it has no joiners yet." : "It may belong to another organizer, or the sample data was reset."}</p>
        </EmptyState>
      </>
    );
  }

  const { pkg } = row;
  const c = pkg.content;
  const joiners = departureJoiners(ctx.db, pkg.id);
  const closed = ctx.db.bookings
    .filter((b) => b.packageId === pkg.id && ["declined", "expired", "cancelled"].includes(b.status))
    .map((b) => bookingView(ctx.db, b.id))
    .filter((v): v is BookingView => v !== null);
  const confirmedSeats = joiners.filter((j) => j.view.booking.status === "confirmed" || j.view.booking.status === "completed").reduce((n, j) => n + j.view.booking.seats, 0);
  const collected = [...joiners.map((j) => j.view), ...closed].reduce((n, v) => n + v.paid, 0);
  const ended = ctx.now.getTime() > new Date(`${c.endDate}T23:59:59.999+08:00`).getTime();
  const live = pkg.status === "published";
  const emptyPaid = closed.reduce((n, v) => n + (v.booking.seatsKept ? v.booking.seats : 0), 0);
  // Same rule the data layer enforces: a departure can be moved only before its start day.
  const movable = canReschedule(pkg, ctx.now);
  const min = minimumStatus(pkg, ctx.db.bookings, ctx.db.payments);
  const leftDays = daysUntil(c.startDate, ctx.now);
  // Same window the data layer warns in: within MIN_ALERT_DAYS of departure, minimum not reached.
  const short = live && !min.reached && leftDays >= 0 && leftDays <= MIN_ALERT_DAYS;

  // What cancelling would do, counted the same way the data layer does it.
  const affected = joiners.map((j) => j.view).filter((v) => ["pending", "awaiting_payment", "confirmed"].includes(v.booking.status));
  const affectedPeople = new Set(affected.map((v) => v.booking.travelerId)).size;
  const affectedSeats = affected.reduce((n, v) => n + v.booking.seats, 0);
  const paidOnes = affected.filter((v) => v.paid > 0);
  const refundTotal = paidOnes.reduce((n, v) => n + v.paid, 0);

  return (
    <>
      <BackTo href="/organizer/departures" label="Departures" />
      <PageHead
        title={c.name}
        eyebrow={<PackageChips pkg={pkg} />}
        action={
          row.pendingRequests > 0 && live ? (
            <ButtonLink href="/organizer/requests" variant="primary">
              Answer {row.pendingRequests} {row.pendingRequests === 1 ? "request" : "requests"}
              <Icon name="arrow-right" size={18} />
            </ButtonLink>
          ) : undefined
        }
      >
        <span className="tabular">{formatDateRange(c.startDate, c.endDate)}</span> · {c.destination}
        {live && !ended ? <span className="font-semibold text-ink"> · {leaving(c.startDate, ctx.now)}</span> : null}
      </PageHead>
      {flash.node}

      {short ? (
        <section aria-labelledby="min-h" className="mb-6 rounded-lg border border-warn/30 bg-warn-wash p-4 sm:p-5">
          <h2 id="min-h" className="flex items-center gap-2 text-lg font-bold text-warn">
            <Icon name="alert" size={20} />
            Not enough joiners yet
          </h2>
          <p className="mt-1 text-ink">
            {leftDays <= 0 ? "The trip leaves today" : <>The trip leaves in <span className="font-mono tabular">{leftDays}</span> {leftDays === 1 ? "day" : "days"}</>}{" "}
            with <span className="font-mono tabular">{min.taken}</span> of the <span className="font-mono tabular">{min.min}</span> joiners it needs. {movable ? "Decide now so joiners can plan:" : "The trip has started, so its dates can no longer move:"}
          </p>
          <ul className="mt-2 space-y-1.5 text-ink-2">
            {movable ? (
              <li className="flex gap-2">
                <Icon name="calendar" size={18} className="mt-0.5 flex-none text-ink-3" />
                <span>
                  <strong className="text-ink">Move the date.</strong> It takes effect at once, no admin approval needed. Everyone booked is asked to accept the new dates or cancel (refunded only if their booking&apos;s terms still allow it).
                </span>
              </li>
            ) : null}
            <li className="flex gap-2">
              <Icon name="ban" size={18} className="mt-0.5 flex-none text-ink-3" />
              <span>
                <strong className="text-ink">Cancel the departure.</strong> Every booking is cancelled and everything paid becomes an approved refund for you to send.
              </span>
            </li>
          </ul>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {movable ? (
              <Button variant="secondary" onClick={() => setRescheduleOpen(true)} aria-haspopup="dialog">
                <Icon name="calendar" size={18} />
                Move the date
              </Button>
            ) : null}
            <Button variant="danger" onClick={() => setCancelOpen(true)} aria-haspopup="dialog">
              <Icon name="ban" size={18} />
              Cancel the departure
            </Button>
          </div>
        </section>
      ) : null}

      {pkg.status === "cancelled" ? (
        <Notice tone="info" icon="ban" title="This departure was cancelled" className="mb-6">
          {pkg.cancelReason ? <>Reason given to joiners: {pkg.cancelReason}. </> : null}Paid bookings have refund records in{" "}
          <Link href="/organizer/refunds" className="font-semibold text-harbor-ink underline">
            Refunds
          </Link>
          .
        </Notice>
      ) : null}

      <section aria-labelledby="sum-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
        <h2 id="sum-h" className="sr-only">
          Summary
        </h2>
        {live ? <SlotsMeter taken={row.taken} total={c.totalSlots} /> : null}
        {live && emptyPaid ? (
          <p className="mt-2 text-sm text-ink-2">
            Includes <span className="font-mono tabular">{emptyPaid}</span> empty {emptyPaid === 1 ? "seat" : "seats"}: paid, cancelled with no refund, so{" "}
            {emptyPaid === 1 ? "it is" : "they are"} not sold again.
          </p>
        ) : null}
        {live && min.min !== null ? (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-3 text-sm">
            <span className="text-ink-2">
              Minimum to go: <span className="font-mono font-semibold tabular text-ink">{min.taken}</span> of{" "}
              <span className="font-mono tabular">{min.min}</span> joined
            </span>
            {min.reached ? (
              <Chip tone="ok" icon="check">
                Minimum reached
              </Chip>
            ) : (
              <Chip tone="warn" icon="users">
                Needs {min.needed} more
              </Chip>
            )}
          </p>
        ) : null}
        <Facts
          className={live ? "mt-4 border-t border-line pt-3" : undefined}
          items={[
            ["Confirmed joiners", <span key="c" className="font-mono tabular">{confirmedSeats}</span>],
            ["Pending requests", <span key="p" className="font-mono tabular">{row.pendingRequests}</span>],
            ["Collected (verified)", <Money key="m" amount={collected} />],
            ["Balance due", c.balanceDueDate ? formatDate(c.balanceDueDate, { month: "short", day: "numeric" }) : "—"],
          ]}
        />
        {live ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4 max-sm:flex-col">
            <ButtonLink href={`/organizer/departures/${pkg.id}/manifest`} variant="secondary" size="sm">
              <Icon name="users" size={16} />
              Passenger list
            </ButtonLink>
            <ButtonLink href={`/organizer/announcements?pkg=${pkg.id}`} variant="secondary" size="sm">
              <Icon name="megaphone" size={16} />
              Post an announcement
            </ButtonLink>
            {movable ? (
              <Button variant="secondary" size="sm" onClick={() => setRescheduleOpen(true)} aria-haspopup="dialog">
                <Icon name="calendar" size={16} />
                Reschedule
              </Button>
            ) : null}
            <ButtonLink href={`/organizer/packages/${pkg.id}`} variant="quiet" size="sm">
              Edit package
            </ButtonLink>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="j-h" className="mt-8">
        <h2 id="j-h" className="mb-3 text-xl font-bold">
          Joiners <span className="font-mono text-base font-semibold tabular text-ink-3">{joiners.length}</span>
        </h2>
        {joiners.length === 0 ? (
          <p className="text-ink-3">{live ? "No bookings yet. Requests appear in Booking requests first." : "No active bookings."}</p>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2 xl:items-start">
            {joiners.map((j) => (
              <JoinerCard key={j.view.booking.id} joiner={j} organizerId={ctx.user.id} now={ctx.now} onCancelOverdue={() => setOverdueFor(j)} />
            ))}
          </ul>
        )}
      </section>

      <DepartureGroupChat ctx={ctx} pkg={pkg} canPost={live} sendVariant={row.pendingRequests > 0 && live ? "secondary" : "primary"} />

      {closed.length ? (
        <section aria-labelledby="cl-h" className="mt-8">
          <h2 id="cl-h" className="mb-3 text-xl font-bold">
            Cancelled, declined and expired <span className="font-mono text-base font-semibold tabular text-ink-3">{closed.length}</span>
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {closed.map((v) => {
              const rf = v.refunds[v.refunds.length - 1];
              return (
                <li key={v.booking.id} className="px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{v.booking.travelerNames.join(", ")}</span>
                    <span className="flex flex-wrap gap-1.5">
                      <StatusChip kind="booking" status={v.booking.status} />
                      {rf ? <RefundStateChip status={rf.status} /> : null}
                    </span>
                  </div>
                  {gaveUpSeat(v) ? (
                    <p className="mt-1 text-sm text-ink-2">
                      {v.booking.cancelKind === "dates" ? "Cancelled after the date change." : "Gave up the seat."} <Money amount={v.paid} className="font-semibold" /> was paid; no refund is due under the booking&apos;s terms.
                      {v.booking.seatsKept ? " The seat stays empty." : ""}
                    </p>
                  ) : null}
                  {v.booking.reason ? <p className="mt-1 text-sm text-ink-3">{v.booking.reason}</p> : null}
                  {rf ? (
                    <p className="mt-1 text-sm text-ink-2">
                      Refund <Money amount={rf.amount} className="font-semibold" />
                      {rf.status === "approved" && v.booking.release ? (
                        <>
                          {" "}
                          to send.{" "}
                          <Link href="/organizer/refunds" className="font-semibold text-harbor-ink underline">
                            Record it in Refunds
                          </Link>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {live && !ended ? (
        <section aria-labelledby="dz-h" className="mt-10 rounded-lg border border-danger/25 p-4 sm:p-5">
          <h2 id="dz-h" className="text-lg font-bold">
            Cancel this departure
          </h2>
          <p className="mt-1 max-w-[62ch] text-ink-2">
            Every active booking is cancelled and the joiners are notified with your reason. Paid bookings get a refund record for what they paid.
          </p>
          <Button variant="danger" className="mt-3 max-sm:w-full" onClick={() => setCancelOpen(true)} aria-haspopup="dialog">
            <Icon name="ban" size={18} />
            Cancel this departure
          </Button>
        </section>
      ) : null}

      <RescheduleDialog
        open={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        pkgName={c.name}
        startDate={c.startDate}
        endDate={c.endDate}
        today={manilaToday(ctx.now)}
        people={affectedPeople}
        bookings={affected.length}
        seats={affectedSeats}
        released={affected.filter((v) => v.booking.release).length}
        onConfirm={(startDate, endDate, reason, cause) => {
          repo.rescheduleDeparture({ packageId: pkg.id, organizerId: ctx.user.id, startDate, endDate, reason, cause });
          setRescheduleOpen(false);
          flash.show(
            <>
              Departure moved to {formatDateRange(startDate, endDate)}. {affectedPeople} {affectedPeople === 1 ? "joiner was" : "joiners were"} asked to accept the new dates or cancel.
            </>,
          );
        }}
      />

      <ReasonDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this departure"
        description={`${c.name} · ${formatDateRange(c.startDate, c.endDate)}`}
        label="Reason for cancelling"
        hint="Required. Every joiner sees it on their booking."
        missingMessage="Give joiners a reason for the cancellation."
        confirmLabel="Cancel departure"
        confirmIcon="ban"
        onConfirm={(reason) => {
          repo.cancelDeparture({ packageId: pkg.id, organizerId: ctx.user.id, reason });
          setCancelOpen(false);
          flash.show(
            <>
              Departure cancelled. {affectedPeople} {affectedPeople === 1 ? "joiner was" : "joiners were"} notified
              {paidOnes.length ? `; ${paidOnes.length} ${paidOnes.length === 1 ? "refund is" : "refunds are"} waiting in Refunds` : ""}.
            </>,
          );
        }}
      >
        <ul className="space-y-1.5">
          <li className="flex gap-2">
            <Icon name="bell" size={18} className="mt-0.5 flex-none text-ink-3" />
            <span>
              <strong className="text-ink">
                {affectedPeople} {affectedPeople === 1 ? "joiner" : "joiners"}
              </strong>{" "}
              on {affected.length} {affected.length === 1 ? "booking" : "bookings"} ({affectedSeats} {affectedSeats === 1 ? "seat" : "seats"}) will be notified.
            </span>
          </li>
          <li className="flex gap-2">
            <Icon name="refund" size={18} className="mt-0.5 flex-none text-ink-3" />
            <span>
              <strong className="text-ink">
                {paidOnes.length} refund {paidOnes.length === 1 ? "record" : "records"}
              </strong>{" "}
              will be created{paidOnes.length ? <>, {formatPeso(refundTotal)} in total, already approved for you to send</> : ", since nobody has paid yet"}.
            </span>
          </li>
          <li className="flex gap-2">
            <Icon name="ban" size={18} className="mt-0.5 flex-none text-ink-3" />
            <span>The departure closes for good. This can&apos;t be undone.</span>
          </li>
        </ul>
        <MoneyOutsideNote>Lakbay does not move money. You send each refund yourself, then record it in Refunds.</MoneyOutsideNote>
      </ReasonDialog>

      <ReasonDialog
        open={overdueFor !== null}
        onClose={() => setOverdueFor(null)}
        title="Cancel for overdue balance"
        description={overdueFor ? `${overdueFor.view.booking.travelerNames.join(", ")}` : undefined}
        label="Reason"
        hint="Required. The joiner sees it on their booking."
        missingMessage="Give the joiner a reason."
        confirmLabel="Cancel booking"
        confirmIcon="ban"
        onConfirm={(reason) => {
          if (!overdueFor) return;
          const j = overdueFor;
          repo.cancelOverdueBooking({ bookingId: j.view.booking.id, organizerId: ctx.user.id, reason });
          setOverdueFor(null);
          flash.show(
            <>
              Cancelled {j.view.booking.travelerNames[0]}&apos;s booking.
              {j.view.paid > 0 ? ` The ${formatPeso(j.view.paid)} already paid is now a refund request in Refunds.` : ""}
            </>,
          );
        }}
      >
        {overdueFor ? (
          <>
            <p>
              The whole booking ({overdueFor.view.booking.seats} {overdueFor.view.booking.seats === 1 ? "seat" : "seats"}) is cancelled and the slots are
              released.
            </p>
            {overdueFor.view.paid > 0 ? (
              <p>
                The <Money amount={overdueFor.view.paid} className="font-semibold text-ink" /> already paid goes through the refund steps: it becomes a
                refund request you decide under your refund policy.
              </p>
            ) : null}
          </>
        ) : null}
      </ReasonDialog>
    </>
  );
}

/** New dates plus a required reason. The data layer checks the dates and throws a RuleError to show here. */
function RescheduleDialog({
  open,
  onClose,
  pkgName,
  startDate,
  endDate,
  today,
  people,
  bookings,
  seats,
  released,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  pkgName: string;
  startDate: string;
  endDate: string;
  today: string;
  people: number;
  bookings: number;
  seats: number;
  released: number;
  onConfirm: (startDate: string, endDate: string, reason: string, cause: "minimum" | "calamity" | "other") => void;
}) {
  const [start, setStart] = useState(startDate);
  const [end, setEnd] = useState(endDate);
  const [cause, setCause] = useState<"minimum" | "calamity" | "other">("other");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStart(startDate);
      setEnd(endDate);
      setCause("other");
    }
  }
  const id = useId();
  // Moving the start keeps the trip the same length.
  const moveStart = (next: string) => {
    if (next && start && end && end >= start) {
      const days = Math.round((new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86_400_000);
      const d = new Date(`${next}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      setEnd(d.toISOString().slice(0, 10));
    }
    setStart(next);
  };
  return (
    <ReasonDialog
      open={open}
      onClose={onClose}
      title="Reschedule this departure"
      description={`${pkgName} · now ${formatDateRange(startDate, endDate)}`}
      label="Reason for moving the trip"
      hint="Required. Every joiner sees it, for example “Typhoon warning on the departure date”."
      missingMessage="Give joiners a reason for moving the trip."
      confirmLabel="Move the trip"
      confirmIcon="calendar"
      confirmVariant="primary"
      onConfirm={(reason) => onConfirm(start, end, reason, cause)}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-start`} label="New start date">
          {(ids) => <Input {...ids} type="date" min={today} value={start} onChange={(e) => moveStart(e.target.value)} />}
        </Field>
        <Field id={`${id}-end`} label="New end date" hint="Follows the start date. Change it if the trip length changes.">
          {(ids) => <Input {...ids} type="date" min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} />}
        </Field>
      </div>
      <fieldset className="space-y-1">
        <legend className="font-semibold text-ink">Why is the trip moving?</legend>
        {(
          [
            ["minimum", "Too few joiners"],
            ["calamity", "Weather or calamity (not the organizer's fault)"],
            ["other", "Another reason"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="radio" name={`${id}-cause`} className="size-[1.125rem] flex-none" checked={cause === value} onChange={() => setCause(value)} />
            <span>{label}</span>
          </label>
        ))}
        <p className="text-sm text-ink-3">
          For the first two, a joiner who cancels can take a full refund or a travel fund with you.
          {released > 0 ? ` ${released === 1 ? "1 booking was" : `${released} bookings were`} already paid out to you, so that one can only take a refund, which you send.` : ""}
        </p>
      </fieldset>
      <ul className="space-y-1.5">
        <li className="flex gap-2">
          <Icon name="bell" size={18} className="mt-0.5 flex-none text-ink-3" />
          <span>
            <strong className="text-ink">
              {bookings} {bookings === 1 ? "booking" : "bookings"}
            </strong>{" "}
            ({seats} {seats === 1 ? "seat" : "seats"}) from {people} {people === 1 ? "traveler" : "travelers"} are told and choose: accept the new dates, or cancel (refunded only if their booking&apos;s terms still allow it).
          </span>
        </li>
        <li className="flex gap-2">
          <Icon name="calendar" size={18} className="mt-0.5 flex-none text-ink-3" />
          <span>The balance due date moves by the same number of days. The admin is told. The change is live at once.</span>
        </li>
      </ul>
    </ReasonDialog>
  );
}

function JoinerCard({ joiner, organizerId, now, onCancelOverdue }: { joiner: Joiner; organizerId: string; now: Date; onCancelOverdue: () => void }) {
  const v = joiner.view;
  const b = v.booking;
  const j = organizerJourneyOf(v, now);
  const id = `jn-${b.id}`;
  return (
    <li aria-labelledby={id} className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={id} className="min-w-0 font-semibold">
          <span className="sr-only">Booking for </span>
          {b.travelerNames[0]}
          {b.seats > 1 ? <span className="font-normal text-ink-2"> + {b.seats - 1}</span> : null}
        </h3>
        <span className="font-mono text-sm tabular text-ink-3">{b.id}</span>
      </div>
      <ul className="mt-1 text-[0.9375rem] text-ink-2">
        {b.travelerNames.map((n, i) => (
          <li key={`${n}-${i}`} className="flex flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
            <span className="min-w-0">{n}</span>
            <BornOn date={b.travelerBirthdates?.[i]} />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <StatusChip kind="booking" status={b.status} />
        <StatusChip kind="payment" status={b.paymentStatus} refund={v.openRefund} />
        {v.overdue ? (
          <Chip tone="danger" icon="alert">
            Overdue
          </Chip>
        ) : null}
        {dateChangeOpen(v, now) ? <DateAnswerChip /> : null}
      </div>
      <SwapReview v={v} organizerId={organizerId} />
      <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-line pt-3">
        <WaitingChip journey={j} />
        <JourneyMeter journey={j} />
      </div>
      <p className="mt-1.5 text-[0.9375rem]">{j.now}</p>
      <Facts
        className="mt-3"
        items={[
          ["Paid", <Money key="p" amount={v.paid} />],
          ["Remaining", <Money key="r" amount={v.remaining} className={v.overdue ? "text-danger" : undefined} />],
        ]}
      />
      {v.overdue && v.graceEndsAt ? (
        <div className="mt-4 rounded-md border border-danger/25 bg-danger-wash/60 p-3">
          <p className="text-sm text-ink">
            <strong>Overdue.</strong> The balance was due {formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}. Both of you were notified. Grace
            period ends <span className="font-mono tabular font-semibold">{formatDateTime(v.graceEndsAt)}</span>.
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
    </li>
  );
}
