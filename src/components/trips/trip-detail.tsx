"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { balanceDueFor, currentUser, liveBookingOnTrip, nowOf, tripView, useDb, type TripView } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatRefundWindow, formatTime } from "@/lib/format";
import { SaveToggle } from "./save-trip";
import { Button, ButtonLink } from "@/components/ui/button";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Stepper } from "@/components/ui/stepper";
import { Card, EmptyState, Loading, Money, Notice, Skeleton } from "@/components/ui/surface";
import { ReportAction } from "@/components/reports/report-dialog";
import { AskQuestion } from "./ask-question";
import { TripGallery } from "./trip-gallery";
import { MinimumStatus, RatingLine, SlotsChip, hasDownPayment, splitDestination } from "./trip-meta";

const DAY = 86_400_000;

function dayDate(start: string, i: number) {
  return new Date(new Date(`${start}T12:00:00+08:00`).getTime() + i * DAY);
}

function BackLink() {
  return (
    <Link href="/trips" className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
      <Icon name="chevron-left" size={18} />
      All trips
    </Link>
  );
}

export function TripDetail({ id }: { id: string }) {
  const db = useDb();
  const [seats, setSeats] = useState(1);
  const [touched, setTouched] = useState(false);

  if (!db) return <TripDetailSkeleton />;

  const trip = tripView(db, id);
  const now = nowOf(db);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);

  if (!trip || !["published", "cancelled"].includes(trip.pkg.status)) {
    return (
      <>
        <BackLink />
        <EmptyState
          as="h1"
          icon="compass"
          title="Trip not found"
          action={
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
          }
        >
          <p>This trip may have been removed, or the link is wrong.</p>
        </EmptyState>
      </>
    );
  }

  const cancelled = trip.pkg.status === "cancelled";
  const departed = trip.c.startDate <= today;
  const user = currentUser(db);
  const mine = user ? liveBookingOnTrip(db.bookings, user.id, trip.pkg.id) : undefined;
  const canRequest = !cancelled && !departed && !trip.isFull && !mine;
  const maxSeats = Math.max(1, trip.slotsLeft);
  // The latest organizer reschedule, only while it still describes the dates shown.
  const moves = trip.pkg.reschedules ?? [];
  const last = moves[moves.length - 1];
  const moved = last && last.newStart === trip.c.startDate ? last : null;
  const n = Math.min(seats, maxSeats);

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-x-10 [grid-template-areas:'head'_'price'_'body'] lg:[grid-template-areas:'head_price'_'body_price']">
      <div className="[grid-area:head]">
        <BackLink />
        <TripHeader trip={trip} canSave={!cancelled && !departed} />
        {moved && !cancelled && !departed ? (
          <Notice tone="warn" icon="calendar" title={`${trip.organizer.brand} rescheduled this trip`} className="mt-4">
            <p>Reason: {moved.reason}</p>
            <p>
              It was {formatDateRange(moved.oldStart, moved.oldEnd)}, now {formatDateRange(moved.newStart, moved.newEnd)}.
            </p>
          </Notice>
        ) : null}
        {cancelled ? (
          <Notice tone="danger" icon="ban" title="The organizer cancelled this departure" className="mt-4">
            {trip.pkg.cancelReason ? <p>Reason: {trip.pkg.cancelReason}</p> : null}
            <p>Joiners with payments get a refund record. It can no longer be requested.</p>
          </Notice>
        ) : departed ? (
          <Notice tone="info" icon="flag" title="This trip has already left" className="mt-4">
            <p>Requests are closed. Browse trips that are still open.</p>
          </Notice>
        ) : null}
      </div>

      <aside aria-label="Price and request" className="mt-6 space-y-4 [grid-area:price] lg:sticky lg:top-6 lg:mt-0">
        <div id="booking" className="scroll-mt-4">
          <PriceCard trip={trip} seats={n} maxSeats={maxSeats} onSeats={(k) => { setTouched(true); setSeats(k); }} canRequest={canRequest} mineId={mine?.id} />
        </div>
        <div className="hidden space-y-4 lg:block">
          <RefundSummary trip={trip} />
          <OrganizerCard trip={trip} />
        </div>
      </aside>

      <div className="[grid-area:body]">
        <TripBody trip={trip} />
      </div>

      {/* Phone and tablet: the request action stays in reach above the tab bar. */}
      <div className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] z-30 mt-8 md:bottom-4 lg:hidden">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 shadow-lift">
          <div className="min-w-0">
            {canRequest ? (
              <>
                <p className="leading-tight">
                  <Money amount={trip.c.pricePerSeat * n} className="text-lg font-semibold" />
                </p>
                <p className="text-sm text-ink-3">
                  for {n} {n === 1 ? "joiner" : "joiners"}
                </p>
              </>
            ) : mine ? (
              <Link href={`/bookings/${mine.id}`} className="inline-flex min-h-11 items-center font-semibold text-harbor">
                View your booking
              </Link>
            ) : (
              <SlotsChip trip={trip} />
            )}
          </div>
          {canRequest ? (
            touched ? (
              <ButtonLink href={`/trips/${trip.pkg.id}/book?seats=${n}`} variant="primary">
                Book this trip
              </ButtonLink>
            ) : (
              <ButtonLink href="#booking" variant="primary" onClick={() => setTouched(true)}>
                Choose joiners
              </ButtonLink>
            )
          ) : mine ? (
            <Button variant="primary" disabled>
              Already Booked
            </Button>
          ) : (
            <ButtonLink href="/trips" variant="secondary">
              Find another trip
            </ButtonLink>
          )}
        </div>
      </div>
    </div>
  );
}

function TripHeader({ trip, canSave }: { trip: TripView; canSave: boolean }) {
  const { c } = trip;
  const { place, region } = splitDestination(c.destination);
  const nights = Math.max(0, trip.days - 1);
  return (
    <div data-full={trip.isFull}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h1 className="min-w-0 flex-1 basis-64 text-2xl font-bold leading-tight sm:text-3xl">{c.name}</h1>
        {canSave ? <SaveToggle id={trip.pkg.id} name={place} /> : null}
      </div>
      <p className="mt-1.5 text-ink-2">
        {place}
        {region ? `, ${region}` : ""}
        {c.international ? " · International" : ""}
        <span aria-hidden="true" className="mx-2 text-line-3">
          ·
        </span>
        <span className="whitespace-nowrap text-sm tabular">{formatDateRange(c.startDate, c.endDate)}</span>
        <span aria-hidden="true" className="mx-2 text-line-3">
          ·
        </span>
        {trip.days} {trip.days === 1 ? "day" : "days"}, {nights} {nights === 1 ? "night" : "nights"}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-2">
        <span>
          by{" "}
          <Link href={`/organizers/${trip.pkg.organizerId}`} className="font-semibold text-ink">
            {trip.organizer.brand}
          </Link>
          {trip.organizer.verification === "verified" ? <VerifiedBadge className="ml-1 size-4" /> : null}
        </span>
        <span aria-hidden="true" className="text-line-3">
          ·
        </span>
        <RatingLine rating={trip.rating} reviewCount={trip.reviewCount} />
      </p>
      <TripGallery photos={c.photos} name={c.name} />
      <dl className="mt-5 grid gap-x-6 gap-y-4 rounded-lg border border-line bg-card p-4 sm:grid-cols-2">
        <Fact icon="pin" term="Meeting point">
          {c.meetingPoint}
          {c.callTime ? <span className="block text-sm text-ink-2">Call time {formatTime(c.callTime)}, day 1</span> : null}
        </Fact>
        <Fact icon="users" term="Group size">
          {c.totalSlots} joiners ·{" "}
          {trip.isFull ? <span className="font-semibold">Full</span> : <span className="font-semibold">{trip.slotsLeft} slots left</span>}
        </Fact>
        <Fact icon="wallet" term="Payment">
          {hasDownPayment(c) ? (
            <>
              In full, or <Money amount={c.downPaymentPerSeat} /> down and the balance by{" "}
              <span className="tabular">{formatDate(balanceDueFor(c), { month: "short", day: "numeric" })}</span>
            </>
          ) : (
            "In full within 24 hours of booking"
          )}
        </Fact>
        <Fact icon="shield" term="Refund">
          {c.refundable === false ? "Non-refundable once paid" : `Refundable ${formatRefundWindow(c.refundDaysBefore)}`}
        </Fact>
      </dl>
    </div>
  );
}

function RefundSummary({ trip }: { trip: TripView }) {
  const { c } = trip;
  return (
    <Card as="div" className="space-y-1">
      <p className="text-sm text-ink-3">Refund policy</p>
      <p className="font-semibold">
        {c.refundable === false ? "Non-refundable once paid" : `Refundable ${formatRefundWindow(c.refundDaysBefore)}`}
      </p>
      <p className="text-sm text-ink-2">If the organizer cancels, you get a full refund.</p>
    </Card>
  );
}

function OrganizerCard({ trip }: { trip: TripView }) {
  return (
    <Card as="div" className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="grid size-12 flex-none place-items-center rounded-md bg-harbor text-card font-display text-lg font-bold">
          {trip.organizer.brand
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")}
        </span>
        <div className="min-w-0">
          <p className="text-sm text-ink-3">Organized by</p>
          <p className="text-lg font-semibold">
            <Link href={`/organizers/${trip.pkg.organizerId}`} className="text-ink">
              {trip.organizer.brand}
            </Link>
            {trip.organizer.verification === "verified" ? <VerifiedBadge className="ml-1.5" /> : null}
          </p>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <RatingLine rating={trip.rating} reviewCount={trip.reviewCount} />
      </p>
      {trip.organizer.bio ? <p className="max-w-[60ch] text-ink-2">{trip.organizer.bio}</p> : null}
      <Link href={`/organizers/${trip.pkg.organizerId}`} className="flex min-h-11 items-center justify-between gap-3 border-t border-line pt-2 font-semibold text-harbor">
        Reviews and other trips
        <Icon name="chevron-right" size={16} />
      </Link>
    </Card>
  );
}

function Fact({ icon, term, children }: { icon: Parameters<typeof Icon>[0]["name"]; term: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon name={icon} size={20} className="mt-0.5 text-harbor" />
      <div className="min-w-0">
        <dt className="text-sm text-ink-3">{term}</dt>
        <dd className="font-medium">{children}</dd>
      </div>
    </div>
  );
}

function PriceCard({
  trip,
  seats,
  maxSeats,
  onSeats,
  canRequest,
  mineId,
}: {
  trip: TripView;
  seats: number;
  maxSeats: number;
  onSeats: (n: number) => void;
  canRequest: boolean;
  /** This account's live booking on the trip, if any. */
  mineId?: string;
}) {
  const { c } = trip;
  const total = c.pricePerSeat * seats;
  const down = c.downPaymentPerSeat * seats;
  const dp = hasDownPayment(c);
  return (
    <Card as="div" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <p className="leading-tight">
          <Money amount={c.pricePerSeat} className="text-2xl font-semibold" />{" "}
          <span className="text-sm text-ink-3">per joiner</span>
          <span className="block text-sm text-ink-3">
            <Money amount={trip.pricePerDay} /> a day
          </span>
        </p>
        <SlotsChip trip={trip} className="whitespace-nowrap max-lg:hidden" />
      </div>
      {c.childPricePerSeat !== undefined || c.infantPricePerSeat !== undefined ? (
        <p className="text-sm text-ink-2">
          Per adult.
          {c.childPricePerSeat !== undefined ? <> Ages 3 to 11: <Money amount={c.childPricePerSeat} />.</> : null}
          {c.infantPricePerSeat !== undefined ? <> Under 3: <Money amount={c.infantPricePerSeat} />.</> : null} Totals here are at the adult price until you enter birth dates.
        </p>
      ) : null}
      {canRequest || trip.isFull ? <MinimumStatus trip={trip} /> : null}

      {canRequest ? (
        <>
          <Stepper label="Joiners" value={seats} max={maxSeats} onChange={onSeats} unit={(k) => (k === 1 ? "joiner" : "joiners")} />
          <dl className="space-y-2 border-t border-line pt-3 text-[0.9375rem]">
            <Row term={`Total for ${seats}`} strong>
              <Money amount={total} />
            </Row>
            {dp ? (
              <>
                <Row term="Pay first (down payment)">
                  <Money amount={down} />
                </Row>
                <Row term={`Balance, due ${formatDate(balanceDueFor(c), { month: "short", day: "numeric" })}`}>
                  <Money amount={total - down} />
                </Row>
              </>
            ) : null}
          </dl>
          <p className="text-sm text-ink-3">
            {dp ? "Pay in full or with a down payment. " : ""}Every joiner is named on the booking. There is no approval to wait for: pay within 24 hours
            of booking, and your slots are taken once your payment is in.
          </p>
          <ButtonLink href={`/trips/${trip.pkg.id}/book?seats=${seats}`} variant="primary" block className="hidden lg:inline-flex">
            Book this trip
          </ButtonLink>
        </>
      ) : mineId ? (
        <div className="space-y-3 border-t border-line pt-3">
          <Button variant="primary" block disabled>
            Already Booked
          </Button>
          <ButtonLink href={`/bookings/${mineId}`} variant="secondary" block>
            View your booking
          </ButtonLink>
        </div>
      ) : (
        <div className="space-y-3 border-t border-line pt-3">
          <p className="text-ink-2">
            {trip.isFull ? "Every slot on this departure is taken, so it can't be requested." : "Requests are closed for this departure."}
          </p>
          <ButtonLink href="/trips" variant="secondary" block className="hidden lg:inline-flex">
            Find another trip
          </ButtonLink>
        </div>
      )}
    </Card>
  );
}

function Row({ term, children, strong }: { term: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cx(strong ? "font-semibold" : "text-ink-2")}>{term}</dt>
      <dd className={cx("text-right", strong && "text-lg font-semibold")}>{children}</dd>
    </div>
  );
}

/** The itinerary with its real dates. Shared by trip detail and the group page. */
export function DayByDay({ c, headingLevel = "h3" }: { c: TripView["c"]; headingLevel?: "h3" | "h4" }) {
  const H = headingLevel;
  return (
    <ol className="space-y-0">
      {c.itinerary.map((d, i) => (
        <li key={i} className="border-t border-line py-4 sm:grid sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-x-4">
          <p className="mb-1 font-mono text-sm leading-snug tabular text-ink-3 sm:mb-0">
            <span className="font-semibold text-harbor sm:block">Day {i + 1}</span>
            <span className="sm:hidden"> · </span>
            {formatDate(dayDate(c.startDate, i), { weekday: "short", month: "short", day: "numeric" })}
          </p>
          <div>
            <H className="text-lg font-semibold leading-snug">{d.title}</H>
            <p className="mt-1 text-ink-2">{d.details}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function TripBody({ trip }: { trip: TripView }) {
  const { c } = trip;
  return (
    <div className="mt-10 space-y-10">
      <section aria-labelledby="itinerary">
        <h2 id="itinerary" className="text-2xl font-bold">
          Day by day
        </h2>
        <div className="mt-4">
          <DayByDay c={c} />
        </div>
      </section>

      {c.travelDocs ? (
        <Notice tone="info" icon="file" title="Visa or passport needed">
          {c.travelDocs}
        </Notice>
      ) : null}

      <div className="grid gap-8 sm:grid-cols-2">
        <section aria-labelledby="included">
          <h2 id="included" className="text-xl font-bold">
            Included
          </h2>
          <ul className="mt-3 space-y-2">
            {c.inclusions.map((x) => (
              <li key={x} className="flex gap-2.5">
                <Icon name="check" size={20} className="mt-0.5 text-ok" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="excluded">
          <h2 id="excluded" className="text-xl font-bold">
            Not included
          </h2>
          {c.exclusions.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {c.exclusions.map((x) => (
                <li key={x} className="flex gap-2.5">
                  <Icon name="x" size={20} className="mt-0.5 text-ink-3" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-ink-2">The organizer listed no exclusions.</p>
          )}
        </section>
      </div>

      {c.thingsToBring?.length ? (
        <section aria-labelledby="bring">
          <h2 id="bring" className="text-xl font-bold">
            What to bring
          </h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {c.thingsToBring.map((x) => (
              <li key={x} className="flex gap-2.5">
                <Icon name="check" size={20} className="mt-0.5 text-harbor" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {c.extraCostPerSeat ? (
        <section aria-labelledby="budget">
          <h2 id="budget" className="text-xl font-bold">
            Budget per joiner
          </h2>
          <dl className="mt-3 space-y-2">
            <Row term="Package price">
              <Money amount={c.pricePerSeat} />
            </Row>
            <Row term="Extra expenses (organizer's estimate)">
              <Money amount={c.extraCostPerSeat} />
            </Row>
            <div className="border-t border-line pt-2">
              <Row term="Estimated total" strong>
                <Money amount={c.pricePerSeat + c.extraCostPerSeat} />
              </Row>
            </div>
          </dl>
          <p className="mt-2 text-sm text-ink-3">Only the package price is paid to book. The rest is what you may spend yourself.</p>
        </section>
      ) : null}

      <section aria-labelledby="refunds">
        <h2 id="refunds" className="text-xl font-bold">
          Refund policy
        </h2>
        <p className="mt-2 font-semibold">
          {c.refundable === false ? "Non-refundable once paid" : `Refundable ${formatRefundWindow(c.refundDaysBefore)}`}
        </p>
        <p className="mt-1 max-w-[65ch] text-ink-2">{c.refundPolicy}</p>
      </section>

      <section aria-labelledby="organizer" className="lg:hidden">
        <h2 id="organizer" className="sr-only">
          Organizer
        </h2>
        <OrganizerCard trip={trip} />
      </section>

      {trip.pkg.status === "published" ? <AskQuestion trip={trip} /> : null}

      <div className="border-t border-line pt-4">
        <ReportAction target={{ packageId: trip.pkg.id }} variant="link" />
      </div>
    </div>
  );
}

export function TripDetailSkeleton() {
  return (
    <Loading label="Loading trip">
      <Skeleton className="mb-4 h-6 w-24" />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:gap-x-10">
        <div className="ticket">
          <div className="ticket-stub space-y-2 px-5 pb-6 pt-5">
            <Skeleton className="h-11 w-2/3" />
            <Skeleton className="h-5 w-1/3" />
          </div>
          <div className="perforation" />
          <div className="space-y-3 p-5">
            <Skeleton className="h-8 w-4/5" />
            <Skeleton className="h-5 w-1/2" />
            <div className="grid gap-4 pt-3 sm:grid-cols-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          </div>
        </div>
        <Skeleton className="mt-6 h-64 rounded-lg lg:mt-0" />
      </div>
    </Loading>
  );
}
