"use client";

import Link from "next/link";
import { currentUser, repo, savedTrips, useDb } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { SignInGate } from "@/components/account/session";
import { CompareModeButton, CompareTray } from "@/components/compare/compare-picker";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { TripTabs } from "./save-trip";
import { TripCard } from "./trip-card";

export function SavedView() {
  const db = useDb();
  if (!db) {
    return (
      <Loading label="Loading saved trips">
        <Skeleton className="mb-4 h-10 w-56" />
        <Skeleton className="h-72 rounded-lg" />
      </Loading>
    );
  }
  const user = currentUser(db);
  if (!user) {
    return (
      <SignInGate title="Sign in to see saved trips" icon="compass" next="/saved">
        Saved trips are kept with your traveler account.
      </SignInGate>
    );
  }
  if (user.role !== "traveler") {
    return (
      <EmptyState as="h1" icon="user" title="Saved trips are for travelers" action={<ButtonLink href="/trips" variant="secondary">Browse trips</ButtonLink>}>
        <p>You are signed in as an {user.role}.</p>
      </EmptyState>
    );
  }
  const { open, gone } = savedTrips(db, user.id);

  return (
    <>
      <header className="mb-4">
        <h1 className="text-3xl font-bold md:text-4xl">Saved trips</h1>
        <p className="mt-1 text-ink-2">Shortlist trips, then turn on Compare to pick two or three and see them side by side.</p>
      </header>
      <TripTabs active="saved" className="mb-5" />
      {open.length > 1 ? <div className="mb-4 flex justify-end"><CompareModeButton /></div> : null}

      {open.length === 0 && gone.length === 0 ? (
        <EmptyState icon="compass" title="No saved trips yet" action={<ButtonLink href="/trips" variant="primary">Browse trips</ButtonLink>}>
          <p>Tap Save on a trip to keep it here while you decide.</p>
        </EmptyState>
      ) : null}

      {open.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {open.map((t) => (
            <li key={t.pkg.id} className="flex min-w-0 flex-col [&>*]:flex-1">
              <TripCard trip={t} />
            </li>
          ))}
        </ul>
      ) : null}

      {gone.length ? (
        <section aria-labelledby="gone-h" className="mt-8">
          <h2 id="gone-h" className="mb-3 text-xl font-bold">
            No longer open
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {gone.map((t) => (
              <li key={t.pkg.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span className="min-w-0">
                  <Link href={`/trips/${t.pkg.id}`} className="font-semibold text-ink [overflow-wrap:anywhere]">
                    {t.c.name}
                  </Link>
                  <span className="block text-sm text-ink-3">
                    {t.pkg.status === "cancelled" ? "Cancelled by the organizer" : "Already left or closed"} · {formatDateRange(t.c.startDate, t.c.endDate)}
                  </span>
                </span>
                <Button variant="quiet" size="sm" onClick={() => repo.toggleSavedTrip({ userId: user.id, packageId: t.pkg.id })}>
                  Remove<span className="sr-only"> {t.c.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <CompareTray />
    </>
  );
}
