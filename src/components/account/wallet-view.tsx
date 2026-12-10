"use client";

import Link from "next/link";
import { currentUser, daysUntil, nowOf, useDb } from "@/lib/db/repo";
import { manilaDate } from "@/lib/db/rules";
import { formatDate } from "@/lib/format";
import { SignInGate } from "@/components/account/session";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { RecordTable } from "@/components/ui/record-dialog";
import { EmptyState, Loading, Money, Skeleton } from "@/components/ui/surface";

/** Every travel fund the traveler holds: what is left, with which organizer, and when it ends. */
const STATE: Record<string, string> = { active: "Active", used: "Used up", expired: "Expired" };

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
  const now = nowOf(db);
  const today = manilaDate(now);
  const funds = (db.travelFunds ?? [])
    .filter((f) => f.travelerId === user.id)
    .map((f) => {
      const org = db.organizers.find((o) => o.userId === f.organizerId)?.brand ?? "the organizer";
      const state = f.amount <= 0 ? "used" : today > f.expiresOn ? "expired" : "active";
      return { f, org, state };
    })
    .sort((a, b) => (a.state === "active" ? 0 : 1) - (b.state === "active" ? 0 : 1) || a.f.expiresOn.localeCompare(b.f.expiresOn));
  // A fund works with one organizer only, so what is left is totalled per organizer, never across them.
  const usable = new Map<string, { org: string; amount: number }>();
  for (const { f, org, state } of funds) {
    if (state === "active") usable.set(f.organizerId, { org, amount: (usable.get(f.organizerId)?.amount ?? 0) + f.amount });
  }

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
          <div className="mb-4 space-y-1 text-xl font-semibold">
            {usable.size === 0 ? (
              <p>No fund to use right now.</p>
            ) : (
              [...usable.entries()].map(([id, u]) => (
                <p key={id}>
                  <Money amount={u.amount} className="text-2xl font-bold" /> to use with {u.org}
                </p>
              ))
            )}
          </div>
          <RecordTable
            label="Travel funds"
            noun="funds"
            rows={funds}
            rowId={(x) => x.f.id}
            now={now}
            columns={[
              { id: "organizer", header: "Organizer", cell: (x) => x.org, sort: true, filter: true },
              { id: "amount", header: "Left", cell: (x) => <Money amount={x.f.amount} />, align: "right", sort: true },
              { id: "expires", header: "Use by", cell: (x) => formatDate(x.f.expiresOn), sort: true },
              { id: "status", header: "Status", filter: true, cell: (x) => <Chip tone={x.state === "active" ? "ok" : "neutral"}>{STATE[x.state]}</Chip> },
            ]}
            spec={{
              searchText: (x) => x.org,
              filterValue: { organizer: (x) => x.org, status: (x) => STATE[x.state] },
              sortValue: { organizer: (x) => x.org, amount: (x) => x.f.amount, expires: (x) => x.f.expiresOn },
            }}
            actions={[{ id: "view", icon: "eye", label: (x) => `View the ${x.org} fund` }]}
            empty={null}
            titleOf={(x) => `Fund with ${x.org}`}
            render={({ f, org, state }) => {
              const days = daysUntil(f.expiresOn, now);
              const active = state === "active";
              return (
                <div data-testid="fund-card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Money amount={f.amount} className={cx("text-2xl font-bold", !active && "text-ink-3")} />
                    <span className="flex flex-wrap gap-1.5">
                      {active && days <= 30 ? (
                        <Chip tone="warn" icon="alert">
                          {days <= 0 ? "Ends today" : days === 1 ? "Ends tomorrow" : `Ends in ${days} days`}
                        </Chip>
                      ) : null}
                      <Chip tone={active ? "ok" : "neutral"}>{STATE[state]}</Chip>
                    </span>
                  </div>
                  <p className="mt-1 text-ink-2">
                    Started with <Money amount={f.total} /> · only with <span className="font-medium text-ink">{org}</span>
                  </p>
                  <p className={cx("mt-1", !active && "text-ink-2")}>
                    {state === "expired"
                      ? `Expired on ${formatDate(f.expiresOn)}. An expired fund can't be used or refunded.`
                      : state === "used"
                        ? "Nothing is left."
                        : `Use it by ${formatDate(f.expiresOn)}. After that it is lost.`}
                  </p>
                  {active ? (
                    <div className="mt-3">
                      <ButtonLink href={`/organizers/${f.organizerId}`} variant="secondary" className="max-sm:w-full">
                        See trips by {org}
                      </ButtonLink>
                      <p className="mt-1.5 text-sm text-ink-3">Choose this fund when you request a seat.</p>
                    </div>
                  ) : null}
                  <Link href={`/bookings/${f.sourceBookingId}`} className="mt-2 inline-flex min-h-11 items-center self-start text-sm underline pointer-fine:min-h-0">
                    See the booking it came from
                  </Link>
                </div>
              );
            }}
          />
        </>
      )}
    </>
  );
}
