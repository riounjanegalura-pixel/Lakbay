"use client";

import Link from "next/link";
import { useState } from "react";
import { currentUser, repo, savedTrips, useDb } from "@/lib/db/repo";
import type { TripView } from "@/lib/db/selectors";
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
  return <SavedList userId={user.id} open={open} gone={gone} />;
}

/**
 * A trip un-saved here stays on the page, dimmed, until you leave: its Save button is the undo, so a
 * stray tap does not lose the shortlist entry and the cards below do not jump.
 */
function SavedList({ userId, open, gone }: { userId: string; open: TripView[]; gone: TripView[] }) {
  const [seen, setSeen] = useState<Record<string, TripView>>({});
  // Remember every trip shown, adjusting during render (not in an effect) so there is no flash.
  const missing = open.filter((t) => !seen[t.pkg.id]);
  if (missing.length) setSeen({ ...seen, ...Object.fromEntries(missing.map((t) => [t.pkg.id, t])) });
  const openIds = new Set(open.map((t) => t.pkg.id));
  const removed = new Set(Object.keys(seen).filter((id) => !openIds.has(id) && !gone.some((t) => t.pkg.id === id)));
  const shown = [...open, ...[...removed].map((id) => seen[id])].sort((a, b) => a.c.startDate.localeCompare(b.c.startDate));

  return (
    <>
      <header className="mb-4">
        <h1 className="text-3xl font-bold md:text-4xl">Saved trips</h1>
        <p className="mt-1 text-ink-2">Trips you saved. Turn on Compare to see two or three side by side.</p>
      </header>
      <TripTabs active="saved" className="mb-5" />
      {open.length > 1 ? <div className="mb-4 flex justify-end"><CompareModeButton /></div> : null}

      {shown.length === 0 && gone.length === 0 ? (
        <EmptyState icon="compass" title="No saved trips yet" action={<ButtonLink href="/trips" variant="primary">Browse trips</ButtonLink>}>
          <p>Tap Save on a trip to keep it here while you decide.</p>
        </EmptyState>
      ) : null}

      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((t) => (
            <li key={t.pkg.id} className="flex min-w-0 flex-col [&>*]:flex-1">
              {removed.has(t.pkg.id) ? (
                <div className="flex min-w-0 flex-col">
                  <p role="status" className="mb-2 text-sm font-semibold text-ink-2">
                    Removed from saved. Tap Save to undo.
                  </p>
                  <div className="saved-removed flex min-w-0 flex-1 flex-col [&>*]:flex-1">
                    <TripCard trip={t} />
                  </div>
                </div>
              ) : (
                <TripCard trip={t} />
              )}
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
                <Button variant="quiet" size="sm" onClick={() => repo.toggleSavedTrip({ userId, packageId: t.pkg.id })}>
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
