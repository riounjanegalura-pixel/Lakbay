"use client";

import Link from "next/link";
import { publishedTrips, useDb } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { Loading } from "@/components/ui/surface";
import { TripCard, TripCardSkeleton } from "@/components/trips/trip-card";

/** Three open trips, soonest first: one featured ticket and two beside it (.trip-feature). */
const SHOWN = 3;

/**
 * "Trips with slots left": real trips from the store, as tickets with the rubber-stamp
 * slots-left mark. Skeletons fill the same grid while the store loads.
 */
export function UpcomingTrips() {
  const db = useDb();
  const trips = db ? publishedTrips(db) : [];
  const open = trips.filter((t) => !t.isFull);
  const shown = open.slice(0, SHOWN);

  return (
    <section aria-labelledby="soon" className="py-14 md:py-20">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h2 id="soon" className="text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
          Trips with slots left
        </h2>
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
            No open trips right now. <Link href="/trips" className="font-semibold text-harbor">See every trip</Link>, including
            full ones.
          </p>
        ) : (
          <ul className="trip-feature">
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
