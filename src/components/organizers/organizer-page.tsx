"use client";

import Link from "next/link";
import { currentUser, organizerPublic, useDb } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Loading, Notice, Skeleton } from "@/components/ui/surface";
import { ReviewQuote, Stars } from "@/components/ui/rating";
import { shortName } from "@/components/account/session";
import { TripCard } from "@/components/trips/trip-card";

function BackLink() {
  return (
    <Link href="/trips" className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
      <Icon name="chevron-left" size={18} />
      All trips
    </Link>
  );
}

/** /organizers/[id]: who runs the trip, what joiners said, what is coming up. */
export function OrganizerPage({ id }: { id: string }) {
  const db = useDb();
  if (!db)
    return (
      <Loading label="Loading organizer">
        <Skeleton className="mb-4 h-6 w-24" />
        <Skeleton className="h-48 rounded-lg" />
        <Skeleton className="mt-8 h-64 rounded-lg" />
      </Loading>
    );
  const o = organizerPublic(db, id);
  if (!o)
    return (
      <>
        <BackLink />
        <EmptyState
          as="h1"
          icon="user"
          title="Organizer not found"
          action={
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
          }
        >
          <p>The link may be wrong, or it was removed.</p>
        </EmptyState>
      </>
    );

  const verified = o.organizer.verification === "verified";
  const suspended = !!o.organizer.suspended;
  const isNew = o.rating === null && o.completedDepartures === 0;
  const viewer = currentUser(db);

  return (
    <>
      <BackLink />
      <div className="ticket">
        <div className="ticket-stub px-5 pb-4 pt-4 sm:px-6 sm:pb-6 sm:pt-5">
          <p className="text-sm font-medium">Trip organizer</p>
          <h1 className="mt-1 font-display text-3xl font-extrabold leading-[0.95] tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-5xl">
            {o.organizer.brand}
            {verified && !suspended ? <VerifiedBadge className="ml-2 size-6 sm:size-8" /> : null}
          </h1>
        </div>
        <div className="perforation" aria-hidden="true" />
        <div className="px-5 pb-4 pt-4 sm:px-6 sm:pb-5 sm:pt-5">
          {suspended ? (
            <Notice tone="danger" icon="ban" title="This organizer is suspended">
              They take no new requests. Confirmed bookings stay.
            </Notice>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {verified ? (
                <>
                  {o.organizer.dotDocName ? (
                    <Chip tone="info" icon="file">
                      DOT accreditation on file
                    </Chip>
                  ) : null}
                  <span className="text-sm text-ink-3">Lakbay checked their documents.</span>
                </>
              ) : (
                <Chip tone="neutral" icon="clock">
                  Not verified yet
                </Chip>
              )}
            </div>
          )}
          {o.organizer.bio ? <p className="mt-3 max-w-[65ch] text-ink-2">{o.organizer.bio}</p> : null}
          {isNew && suspended ? null : isNew ? (
            <p className="mt-3 border-t border-line pt-3 text-ink-2">New on Lakbay: no reviews or completed trips yet.</p>
          ) : (
            <dl className="mt-3 grid grid-cols-3 gap-x-4 border-t border-line pt-3">
              <div>
                <dt className="text-sm text-ink-3">Rating</dt>
                <dd className="mt-0.5">
                  {o.rating === null ? (
                    <span className="text-sm text-ink-2">No reviews yet</span>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-x-2">
                      <span className="font-mono text-xl font-semibold tabular">{o.rating.toFixed(1)}</span>
                      <Stars value={o.rating} className="max-sm:hidden" />
                      <span className="text-sm text-ink-3">
                        {o.reviewCount} {o.reviewCount === 1 ? "review" : "reviews"}
                      </span>
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-ink-3">Completed trips</dt>
                <dd className="mt-0.5 font-mono text-xl font-semibold tabular">{o.completedDepartures}</dd>
              </div>
              {suspended ? null : (
                <div>
                  <dt className="text-sm text-ink-3">Upcoming trips</dt>
                  <dd className="mt-0.5 font-mono text-xl font-semibold tabular">{o.upcoming.length}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </div>

      {suspended ? null : (
        <section aria-labelledby="upcoming-h" className="mt-8">
          <h2 id="upcoming-h" className="text-2xl font-bold">
            Upcoming trips
          </h2>
          {o.upcoming.length === 0 ? (
            <p className="mt-3 text-ink-2">No upcoming departures from {o.organizer.brand} right now.</p>
          ) : (
            <>
              {!viewer || viewer.role === "traveler" ? (
                <p className="mt-1 text-ink-2">Have a question? Open a trip and choose Ask the organizer.</p>
              ) : null}
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {o.upcoming.map((t) => (
                  <li key={t.pkg.id} className="grid">
                    <TripCard trip={t} headingLevel="h3" organizerLine={false} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section aria-labelledby="reviews-h" className="mt-12">
        <h2 id="reviews-h" className="text-2xl font-bold">
          Reviews
        </h2>
        {o.reviews.length === 0 ? (
          <p className="mt-3 max-w-[60ch] text-ink-2">No reviews yet. Joiners can review a trip once it is completed, one review per booking.</p>
        ) : (
          <ul className="mt-4 grid max-w-3xl gap-3">
            {o.reviews.map((r) => (
              <li key={r.review.id}>
                <ReviewQuote review={r.review} author={shortName(r.traveler.name)} trip={r.trip?.c.name} className="bg-card shadow-paper" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
