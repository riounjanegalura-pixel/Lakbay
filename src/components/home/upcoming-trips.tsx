"use client";

import Link from "next/link";
import { currentUser, publishedTrips, travelerBookings, useDb } from "@/lib/db/repo";
import { bookedPackageIds } from "@/components/bookings/booking-order";
import { ButtonLink } from "@/components/ui/button";
import { Loading } from "@/components/ui/surface";
import { TripCard, TripCardSkeleton } from "@/components/trips/trip-card";
import { useReveal } from "./scroll-motion";

/** Three open trips, soonest first: one featured ticket and two beside it (.trip-feature). */
const SHOWN = 3;

/**
 * "Trips with slots left": real trips from the store, as tickets with the rubber-stamp
 * slots-left mark. Skeletons fill the same grid while the store loads. A signed-in traveler
 * is not shown trips they already have an open booking on (those are under "Your trips").
 */
export function UpcomingTrips() {
  const db = useDb();
  const trips = db ? publishedTrips(db) : [];
  const user = db ? currentUser(db) : null;
  const booked = db && user?.role === "traveler" ? bookedPackageIds(travelerBookings(db, user.id)) : new Set<string>();
  const open = trips.filter((t) => !t.isFull);
  const fresh = open.filter((t) => !booked.has(t.pkg.id));
  const shown = fresh.slice(0, SHOWN);
  const hidesBooked = fresh.length < open.length;
  // The cards settle in one after another as the strip scrolls into view.
  const reveal = useReveal<HTMLUListElement>("kids");

  return (
    <section aria-labelledby="soon" className="py-14 md:py-20">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="soon" className="text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
            Trips with slots left
          </h2>
          {hidesBooked ? <p className="mt-1 text-ink-2">Trips you&apos;ve already booked aren&apos;t shown here.</p> : null}
        </div>
        {!db || open.length > 0 ? (
          <Link
            href="/trips?slots=1"
            className="hidden min-h-11 items-center font-semibold text-harbor underline-offset-4 hover:underline sm:inline-flex"
          >
            {db ? `See all ${open.length} open trips` : "See all open trips"}
          </Link>
        ) : null}
      </div>
      <div className="trip-feature-wrap">
        {!db ? (
          <Loading label="Loading trips">
            <div className="trip-feature">
              {Array.from({ length: SHOWN }, (_, i) => (
                <TripCardSkeleton key={i} />
              ))}
            </div>
          </Loading>
        ) : shown.length === 0 ? (
          <p className="text-ink-2">
            {hidesBooked ? "You already have a booking on every open trip." : "No open trips right now."}{" "}
            <Link href="/trips" className="font-semibold text-harbor underline">See every trip</Link>, including full ones.
          </p>
        ) : (
          <ul {...reveal} className="trip-feature">
            {shown.map((t, i) => (
              <li key={t.pkg.id} className="flex [&>article]:w-full">
                <TripCard trip={t} headingLevel="h3" feature={i === 0} slots="stamp" />
              </li>
            ))}
          </ul>
        )}
      </div>
      {!db || open.length > 0 ? (
        <div className="mt-5 sm:hidden">
          <ButtonLink href="/trips?slots=1" variant="secondary" block>
            See all open trips
          </ButtonLink>
        </div>
      ) : null}
      <p className="mt-4 text-sm text-ink-3">Trips, organizers and prices are sample data for this demo.</p>
    </section>
  );
}
