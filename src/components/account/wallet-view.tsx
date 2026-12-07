"use client";

import Link from "next/link";
import { currentUser, nowOf, useDb } from "@/lib/db/repo";
import { manilaDate } from "@/lib/db/rules";
import { formatDate, formatPeso } from "@/lib/format";
import { SignInGate } from "@/components/account/session";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";

/** Every travel fund the traveler holds: what is left, with which organizer, and when it ends. */
export function WalletView() {
  const db = useDb();
  if (!db) {
    return (
      <Loading label="Loading your travel funds">
        <Skeleton className="mb-4 h-10 w-56" />
        <Skeleton className="h-48 rounded-lg" />
      </Loading>
    );
  }
  const user = currentUser(db);
  if (!user) {
    return (
      <SignInGate title="Sign in to see your travel funds" icon="compass" next="/wallet">
        Travel funds are kept with your traveler account.
      </SignInGate>
    );
  }
  if (user.role !== "traveler") {
    return <EmptyState as="h1" icon="user" title="Travel funds are for travelers" action={<ButtonLink href="/trips" variant="secondary">Browse trips</ButtonLink>}>{null}</EmptyState>;
  }
  const today = manilaDate(nowOf(db));
  const funds = (db.travelFunds ?? [])
    .filter((f) => f.travelerId === user.id)
    .map((f) => {
      const org = db.organizers.find((o) => o.userId === f.organizerId)?.brand ?? "the organizer";
      const state = f.amount <= 0 ? "used" : today > f.expiresOn ? "expired" : "active";
      return { f, org, state };
    })
    .sort((a, b) => (a.state === "active" ? 0 : 1) - (b.state === "active" ? 0 : 1) || a.f.expiresOn.localeCompare(b.f.expiresOn));
  const left = funds.filter((x) => x.state === "active").reduce((n, x) => n + x.f.amount, 0);

  return (
    <>
      <header className="mb-4">
        <h1 className="text-3xl font-bold md:text-4xl">Travel fund wallet</h1>
        <p className="mt-1 text-ink-2">Money kept as credit when a trip was moved or cancelled. Each fund works only with the organizer it came from, for one year.</p>
      </header>
      {funds.length === 0 ? (
        <EmptyState icon="compass" title="No travel funds" action={<ButtonLink href="/trips" variant="primary">Browse trips</ButtonLink>}>
          <p>If a trip is moved for too few joiners or a calamity and you choose a travel fund, it shows up here.</p>
        </EmptyState>
      ) : (
        <>
          <p className="mb-4 text-lg">
            Usable now: <span className="font-semibold">{formatPeso(left)}</span>
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {funds.map(({ f, org, state }) => (
              <li key={f.id} className="rounded-lg border border-line p-4" data-testid="fund-card">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-2xl font-bold tabular">{formatPeso(f.amount)}</span>
                  <span className="text-sm text-ink-2">{state === "active" ? "Active" : state === "used" ? "Used up" : "Expired"}</span>
                </div>
                <p className="mt-1 text-ink-2">
                  Started with {formatPeso(f.total)} · only with <span className="font-medium text-ink">{org}</span>
                </p>
                <p className="mt-1">
                  {state === "expired"
                    ? `Expired on ${formatDate(f.expiresOn)}. An expired fund can't be used or refunded.`
                    : state === "used"
                      ? "Nothing is left."
                      : `Use it by ${formatDate(f.expiresOn)}. After that it is lost.`}
                </p>
                <Link href={`/bookings/${f.sourceBookingId}`} className="mt-2 inline-block text-sm underline">
                  See the booking it came from
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
