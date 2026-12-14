"use client";

import Link from "next/link";
import { currentUser, nowOf, travelerBookings, useDb, type BookingView } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Loading, Money, Skeleton } from "@/components/ui/surface";
import { splitDestination } from "@/components/trips/trip-meta";
import { JourneyMeter, WaitingChip, journeyOf } from "@/components/bookings/booking-progress";
import { homeAgenda } from "@/components/bookings/booking-order";
import { HomeSearch } from "./home-search";

/**
 * Home for anyone signed in (shown by `.app-only`, so it never flashes for a signed-out visitor).
 * A traveler sees "Your trips": the booking the bookings list marks "Next up" as a ticket that holds
 * the page's one orange button, the other bookings waiting on them, and those waiting on the
 * organizer. Then the search, outlined while a booking holds the orange. Organizers and admins get
 * a pointer to their overview and the search.
 */
export function HomeSignedIn() {
  const db = useDb();
  const user = db ? currentUser(db) : null;

  if (!db) {
    // Same boxes as the loaded section (heading, ticket, side lists), so nothing below jumps.
    return (
      <Loading label="Loading your trips">
        <div className="pt-2 pb-12 md:pt-8 md:pb-14">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="mt-3 h-5 w-full max-w-md" />
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Skeleton className="h-[26rem] rounded-lg" />
            <Skeleton className="hidden h-64 rounded-lg lg:block" />
          </div>
        </div>
      </Loading>
    );
  }
  if (!user) return null;

  if (user.role !== "traveler") {
    const overview = user.role === "admin" ? "/admin" : "/organizer";
    return (
      <section aria-labelledby="mine-title" className="pt-2 pb-12 md:pt-8 md:pb-14">
        <h1 id="mine-title" className="text-4xl font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-5xl">
          Trips on Lakbay
        </h1>
        <p className="mt-3 max-w-[56ch] text-lg text-ink-2">
          You&apos;re signed in as an {user.role}. Your queues are on{" "}
          <Link href={overview} className="font-semibold text-harbor underline">
            your overview
          </Link>
          . This is what joiners see.
        </p>
        <HomeSearch id="mine" className="mt-8" />
      </section>
    );
  }

  const rows = travelerBookings(db, user.id);
  const { next, yours, waiting } = homeAgenda(rows);
  const now = nowOf(db);
  const needs = (next ? 1 : 0) + yours.length;
  const side = yours.length + waiting.length > 0;
  const any = next !== null || side;

  return (
    <>
      <section aria-labelledby="mine-title" className="pt-2 md:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
          <div>
            <h1 id="mine-title" className="text-[2rem] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[2.625rem]">
              Your trips
            </h1>
            <p className="mt-1.5 max-w-[60ch] text-ink-2 sm:mt-2 sm:text-lg">{summary(needs, waiting.length)}</p>
          </div>
          {rows.length > 0 ? (
            <Link href="/bookings" className="hidden min-h-11 items-center font-semibold text-harbor underline-offset-4 hover:underline sm:inline-flex">
              All {rows.length} bookings
            </Link>
          ) : null}
        </div>

        {any ? (
          <div
            className={cx(
              "mt-4 grid items-start gap-4 sm:mt-6 lg:gap-6",
              next && side && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
              next && !side && "max-w-3xl",
              !next && "md:grid-cols-2",
            )}
          >
            {next ? <NextUp v={next} now={now} /> : null}
            {side ? (
              <div className={cx("grid gap-4", !next && "md:col-span-2 md:grid-cols-2 md:items-start")}>
                {yours.length > 0 ? (
                  <AgendaList id="mine-yours" title={next ? "Also needs you" : "Needs you"} rows={yours} now={now} tone="yours" />
                ) : null}
                {waiting.length > 0 ? (
                  <AgendaList id="mine-waiting" title="Waiting on the organizer" rows={waiting} now={now} tone="waiting" />
                ) : null}
              </div>
            ) : null}
          </div>
        ) : rows.length === 0 ? (
          <p className="mt-3 max-w-[60ch] text-ink-2">
            When you request a slot, it shows here with what you owe and who it&apos;s waiting on.
          </p>
        ) : null}
        {rows.length > 0 ? (
          <Link href="/bookings" className="mt-2 inline-flex min-h-11 items-center font-semibold text-harbor underline-offset-4 hover:underline sm:hidden">
            All {rows.length} bookings
          </Link>
        ) : null}
      </section>

      <section aria-labelledby="mine-find" className="pt-12 pb-4 md:pt-14">
        <h2 id="mine-find" className="text-2xl font-bold tracking-[-0.03em] sm:text-[1.625rem]">
          {rows.length > 0 ? "Find another trip" : "Find a trip"}
        </h2>
        <HomeSearch id="mine" quiet={next !== null} className="mt-4" />
      </section>
    </>
  );
}

/** One sentence: how many bookings need the traveler, and how many wait on an organizer. */
function summary(needs: number, waiting: number): string {
  if (needs === 0 && waiting === 0) return "Nothing needs you right now.";
  const parts: string[] = [];
  if (needs > 0) parts.push(needs === 1 ? "One booking needs something from you." : `${needs} bookings need something from you.`);
  if (waiting > 0) {
    const noun = needs > 0 ? "" : waiting === 1 ? " booking" : " bookings";
    parts.push(`${waiting === 1 ? "One" : waiting}${noun} ${waiting === 1 ? "is" : "are"} waiting on the organizer.`);
  }
  return parts.join(" ");
}

const AMOUNT_LABEL = { full: "Full payment", down: "Down payment", balance: "Balance" } as const;

/**
 * The booking that needs the traveler soonest, as a printed ticket: place and dates on the stub,
 * then what to send and when the hold ends, in large mono, and the page's one orange button.
 */
function NextUp({ v, now }: { v: BookingView; now: Date }) {
  const { booking: b, trip } = v;
  const a = v.nextAction;
  const { place, region } = splitDestination(trip.c.destination);
  const j = journeyOf(v, now);
  const org = trip.organizer.brand;
  const holds = a.kind === "pay" || a.kind === "reupload";
  const after =
    a.kind === "pay" ? "Your seats are taken once your payment is in. If none arrives in time, the booking expires." : a.detail;

  return (
    <article aria-labelledby="mine-next" className="ticket flex min-w-0 flex-col border-2 border-sun/60 shadow-lift">
      <div className="ticket-stub flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-4 pb-3.5 pt-3 sm:px-6 sm:pb-5 sm:pt-5">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p>
          <p className="mt-0.5 font-display text-[2.125rem] font-extrabold leading-none tracking-[-0.035em] [overflow-wrap:anywhere] sm:text-[3.5rem]">
            {place}
          </p>
          {region ? <p className="mt-1.5 hidden text-sm font-medium opacity-85 sm:block">{region}</p> : null}
        </div>
        <p className="ml-auto flex-none text-right font-mono text-sm font-semibold leading-tight tabular sm:text-[0.9375rem]">
          {formatDateRange(trip.c.startDate, trip.c.endDate)}
        </p>
      </div>
      <div className="perforation" aria-hidden="true" />
      <div className="flex flex-col gap-3 px-4 pb-4 pt-3.5 sm:gap-4 sm:px-6 sm:pb-6 sm:pt-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <WaitingChip journey={j} />
          {v.overdue ? (
            <Chip tone="danger" icon="alert">
              Overdue
            </Chip>
          ) : null}
          <JourneyMeter journey={j} />
        </div>
        <div>
          <h2 id="mine-next" className="text-[1.0625rem] font-semibold leading-snug sm:text-xl">
            {trip.c.name}
          </h2>
          <p className="mt-0.5 hidden text-ink-3 sm:block">
            With {org}, {b.seats} {b.seats === 1 ? "joiner" : "joiners"}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 border-y border-line py-2.5 sm:gap-4 sm:py-4">
          {v.nextRequired ? (
            <div className="min-w-0">
              <dt className="text-sm text-ink-3">Send</dt>
              <dd>
                <Money amount={v.nextRequired.amount} className="text-2xl font-semibold tracking-[-0.02em] sm:text-[2rem]" />
              </dd>
              <dd className="hidden text-sm text-ink-3 sm:block">{AMOUNT_LABEL[v.nextRequired.kind]}, by GCash or bank transfer</dd>
            </div>
          ) : null}
          {a.deadline ? (
            <div className="min-w-0">
              <dt className="text-sm text-ink-3">{holds ? "Hold ends in" : "Due in"}</dt>
              <dd>
                <Countdown
                  to={a.deadline}
                  suffix=""
                  className="flex-col gap-0 text-2xl tracking-[-0.02em] text-sun-ink sm:text-[2rem] [&>span]:tracking-normal"
                />
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {a.href ? (
            <ButtonLink href={a.href} variant="primary" className="w-full sm:w-auto sm:px-6">
              {a.label}
            </ButtonLink>
          ) : null}
          <Link href={`/bookings/${b.id}`} className="inline-flex min-h-11 items-center font-semibold text-harbor underline-offset-4 hover:underline">
            See the booking
          </Link>
        </div>
        {after ? <p className="max-w-[60ch] text-sm text-ink-2 sm:text-base">{after}</p> : null}
      </div>
    </article>
  );
}

/**
 * Bookings as rows, each a link to its next step: place, what happens next, and the time left.
 * "yours" rows say what to do (the action's own words); "waiting" rows say who is deciding.
 */
function AgendaList({
  id,
  title,
  rows,
  now,
  tone,
}: {
  id: string;
  title: string;
  rows: BookingView[];
  now: Date;
  tone: "yours" | "waiting";
}) {
  return (
    <section aria-labelledby={id} className={tone === "yours" ? "rounded-lg border border-line bg-card shadow-paper" : "rounded-lg bg-paper-2"}>
      <h2 id={id} className={tone === "yours" ? "px-4 pt-3.5 pb-1.5 text-lg font-semibold sm:px-5" : "px-4 pt-3 pb-1 font-semibold text-ink-2 sm:px-5"}>
        {title}
      </h2>
      <ul>
        {rows.map((v) => {
          const a = v.nextAction;
          const { place } = splitDestination(v.trip.c.destination);
          const line = tone === "yours" ? a.label : journeyOf(v, now).now;
          return (
            <li key={v.booking.id} className={tone === "yours" ? "border-t border-line" : undefined}>
              <Link
                href={a.href ?? `/bookings/${v.booking.id}`}
                className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 px-4 py-3 text-ink no-underline hover:bg-paper sm:px-5"
              >
                <span className="font-display text-lg font-bold tracking-[-0.02em] text-harbor-ink sm:text-xl">{place}</span>
                {a.deadline ? (
                  <Countdown
                    to={a.deadline}
                    showAbsolute={false}
                    className={tone === "yours" && (a.kind === "pay" || a.kind === "reupload") ? "text-sm text-sun-ink" : "text-sm text-ink-3"}
                  />
                ) : (
                  <span />
                )}
                <span className="col-span-2 text-[0.9375rem] text-ink-2">
                  {line}
                  <span className="sr-only">, {v.trip.c.name}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
