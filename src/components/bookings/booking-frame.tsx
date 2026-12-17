"use client";

import Link from "next/link";
import type { ReactNode, RefObject } from "react";
import { bookingView, currentUser, nowOf, useDb, type BookingView, type DbState } from "@/lib/db/repo";
import { formatDate, formatDateRange } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState, Loading, Money, Skeleton } from "@/components/ui/surface";
import { splitDestination } from "@/components/trips/trip-meta";
import { SignInGate } from "@/components/account/session";
import { BookingProgress, journeyOf } from "./booking-progress";

/** The booking if it exists and belongs to the signed-in traveler, else the screen to show instead. */
export function ownedBooking(db: DbState, id: string): { v: BookingView } | { blocked: ReactNode } {
  const v = bookingView(db, id);
  const user = currentUser(db);
  if (!v)
    return {
      blocked: (
        <Gate back="/bookings" backLabel="My bookings" icon="ticket" title="Booking not found" action={<ButtonLink href="/bookings" variant="primary">My bookings</ButtonLink>}>
          The link may be wrong, or it was removed.
        </Gate>
      ),
    };
  if (!user)
    return {
      blocked: (
        <SignInGate title="Sign in to see this booking" icon="ticket">
          Bookings belong to the traveler who made the request. Sign in with that account and you come straight back here.
        </SignInGate>
      ),
    };
  if (v.booking.travelerId !== user.id)
    return {
      blocked: (
        <Gate back="/bookings" backLabel="My bookings" icon="user" title="This booking belongs to another account" action={<ButtonLink href="/bookings" variant="secondary">My bookings</ButtonLink>}>
          Only the traveler who made the request can pay for or cancel it. Sign in as them to do that.
        </Gate>
      ),
    };
  return { v };
}

export function Gate({
  back,
  backLabel,
  icon,
  title,
  action,
  children,
}: {
  back: string;
  backLabel: string;
  icon: IconName;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <BackTo href={back} label={backLabel} />
      <EmptyState as="h1" icon={icon} title={title} action={action}>
        <p>{children}</p>
      </EmptyState>
    </>
  );
}

export function BackTo({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
      <Icon name="chevron-left" size={18} />
      {label}
    </Link>
  );
}

/** Eyebrow (place and dates), the page title, the trip line, then the journey. */
export function BookingPageHead({
  v,
  title,
  titleRef,
  progress = true,
}: {
  v: BookingView;
  title: string;
  titleRef?: RefObject<HTMLHeadingElement | null>;
  /** Off where the page's own content matters more than the journey bar (the group page). */
  progress?: boolean;
}) {
  const { trip, booking: b } = v;
  const { place } = splitDestination(trip.c.destination);
  // Pages render this only once the store has loaded, so the store's clock is there.
  const db = useDb();
  const now = db ? nowOf(db) : new Date();
  return (
    <>
      <BackTo href={`/bookings/${b.id}`} label="Booking details" />
      <header className="mb-4">
        <p className="font-mono text-sm font-semibold uppercase tracking-wide text-harbor tabular">
          {place} · {formatDateRange(trip.c.startDate, trip.c.endDate)}
        </p>
        <h1 ref={titleRef} tabIndex={-1} className="mt-1 text-3xl font-bold leading-tight focus:outline-none md:text-4xl">
          {title}
        </h1>
        <p className="mt-1 text-ink-2">
          {trip.c.name} · {b.seats} {b.seats === 1 ? "joiner" : "joiners"} · <span className="font-mono text-sm tabular">{b.id}</span>
        </p>
      </header>
      {progress ? <BookingProgress journey={journeyOf(v, now)} /> : null}
    </>
  );
}

/** Total, down, balance, paid, remaining. Money in mono, the remaining amount strongest. */
export function LedgerCard({ v, className }: { v: BookingView; className?: string }) {
  const b = v.booking;
  const split = b.plan === "down_plus_balance";
  return (
    <section aria-labelledby="ledger-h" className={className}>
      <div className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
        <h2 id="ledger-h" className="text-lg font-bold">
          Ledger
        </h2>
        <dl className="mt-3 space-y-2 text-[0.9375rem]">
          <Line term={`Total (${b.seats} × ${new Intl.NumberFormat("en-PH").format(b.pricePerSeat)})`}>
            <Money amount={v.total} />
          </Line>
          {split ? (
            <>
              <Line term="Down payment">
                <Money amount={v.down} />
              </Line>
              {v.remaining > 0 ? (
                <Line term={`Balance, due ${formatDate(b.balanceDueDate, { month: "short", day: "numeric" })}`}>
                  <Money amount={v.balance} />
                </Line>
              ) : null}
            </>
          ) : (
            <Line term="Plan">Pay in full</Line>
          )}
          <Line term="Paid and verified" className="border-t border-line pt-2">
            <Money amount={v.paid} />
          </Line>
          {v.seatGivenUp ? (
            <Line term="Remaining">Not due: booking cancelled</Line>
          ) : (
            <Line term="Remaining" strong>
              <Money amount={v.remaining} className={v.overdue ? "text-danger" : undefined} />
            </Line>
          )}
        </dl>
      </div>
    </section>
  );
}

function Line({ term, children, strong, className }: { term: string; children: ReactNode; strong?: boolean; className?: string }) {
  return (
    <div className={["flex items-baseline justify-between gap-3", className].filter(Boolean).join(" ")}>
      <dt className={strong ? "font-semibold" : "text-ink-2"}>{term}</dt>
      <dd className={strong ? "text-right text-lg font-semibold" : "text-right"}>{children}</dd>
    </div>
  );
}

export function FrameSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <Skeleton className="mb-4 h-6 w-36" />
      <Skeleton className="mb-2 h-5 w-64 max-w-full" />
      <Skeleton className="mb-5 h-10 w-72 max-w-full" />
      <Skeleton className="h-28 rounded-lg" />
      <Skeleton className="mt-6 h-80 rounded-lg" />
    </Loading>
  );
}
