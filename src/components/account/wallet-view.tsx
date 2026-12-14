"use client";

import Link from "next/link";
import { creditBalance, creditHistory, currentUser, daysUntil, nowOf, useDb } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { SignInGate } from "@/components/account/session";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { RecordTable } from "@/components/ui/record-dialog";
import { EmptyState, Loading, Money, Skeleton } from "@/components/ui/surface";

/** The traveler's Lakbay credit: balance, when each part expires, and where it came from and went. */
const STATE: Record<string, string> = { active: "Active", used: "Used up", expired: "Expired" };

export function WalletView() {
  const db = useDb();
  if (!db) {
    return (
      <Loading label="Loading your Lakbay credit">
        <Skeleton className="mb-4 h-10 w-56" />
        <Skeleton className="h-48 rounded-lg" />
      </Loading>
    );
  }
  const user = currentUser(db);
  if (!user) {
    return (
      <SignInGate title="Sign in to see your Lakbay credit" icon="compass" next="/wallet">
        Lakbay credit is kept with your traveler account.
      </SignInGate>
    );
  }
  if (user.role !== "traveler") {
    return <EmptyState as="h1" icon="user" title="Lakbay credit is for travelers" action={<ButtonLink href="/trips" variant="secondary">Browse trips</ButtonLink>}>{null}</EmptyState>;
  }
  const now = nowOf(db);
  const balance = creditBalance(db, user.id, now);
  const funds = creditHistory(db, user.id, now)
    .map((h) => ({ ...h, state: h.credit.amount <= 0 ? "used" : h.expired ? "expired" : "active" }))
    .sort((a, b) => (a.state === "active" ? 0 : 1) - (b.state === "active" ? 0 : 1) || a.credit.expiresOn.localeCompare(b.credit.expiresOn));
  const nextExpiry = funds.find((x) => x.state === "active")?.credit.expiresOn;

  return (
    <>
      <header className="mb-4">
        <h1 className="text-3xl font-bold md:text-4xl">Lakbay credit</h1>
        <p className="mt-1 text-ink-2">Money you get back as credit when you cancel, or choose credit when a trip is cancelled or moved. It works on any trip of any organizer for 365 days, and is used automatically when you book.</p>
      </header>
      {funds.length === 0 ? (
        <EmptyState icon="compass" title="No Lakbay credit" action={<ButtonLink href="/trips" variant="primary">Browse trips</ButtonLink>}>
          <p>When you cancel a paid booking inside its refund window, the money comes back here as credit.</p>
        </EmptyState>
      ) : (
        <>
          <div className="mb-4 text-xl font-semibold" data-testid="credit-balance">
            <p>
              <Money amount={balance} className="text-2xl font-bold" /> to use on any trip
            </p>
            {nextExpiry ? <p className="text-base font-normal text-ink-2">Part of it ends on {formatDate(nextExpiry)}. The oldest credit is used first.</p> : null}
          </div>
          <RecordTable
            label="Lakbay credit"
            noun="credits"
            rows={funds}
            rowId={(x) => x.credit.id}
            now={now}
            columns={[
              { id: "from", header: "From", cell: (x) => x.tripName ?? "A booking", sort: true },
              { id: "amount", header: "Left", cell: (x) => <Money amount={x.credit.amount} />, align: "right", sort: true },
              { id: "expires", header: "Use by", cell: (x) => formatDate(x.credit.expiresOn), sort: true },
              { id: "status", header: "Status", filter: true, cell: (x) => <Chip tone={x.state === "active" ? "ok" : "neutral"}>{STATE[x.state]}</Chip> },
            ]}
            spec={{
              searchText: (x) => x.tripName ?? "",
              filterValue: { status: (x) => STATE[x.state] },
              sortValue: { from: (x) => x.tripName ?? "", amount: (x) => x.credit.amount, expires: (x) => x.credit.expiresOn },
            }}
            actions={[{ id: "view", icon: "eye", label: (x) => `View the credit from ${x.tripName ?? "a booking"}` }]}
            empty={null}
            titleOf={(x) => `Credit from ${x.tripName ?? "a booking"}`}
            render={({ credit: f, state, spent }) => {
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
                    Started with <Money amount={f.total} /> on {formatDate(f.issuedAt.slice(0, 10))}
                  </p>
                  <p className={cx("mt-1", !active && "text-ink-2")}>
                    {state === "expired"
                      ? `Expired on ${formatDate(f.expiresOn)}. Expired credit can't be used or refunded.`
                      : state === "used"
                        ? "Nothing is left."
                        : `Use it by ${formatDate(f.expiresOn)}. After that it is lost.`}
                  </p>
                  {spent.length ? (
                    <ul className="mt-2 space-y-1 text-sm">
                      {spent.map((x, i) => (
                        <li key={i}>
                          <Money amount={x.amount} /> {x.returned ? "came back from" : "spent on"}{" "}
                          <Link href={`/bookings/${x.bookingId}`} className="underline">{x.tripName ?? "a booking"}</Link> · {formatDate(x.at.slice(0, 10))}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {active ? (
                    <div className="mt-3">
                      <ButtonLink href="/trips" variant="secondary" className="max-sm:w-full">Browse trips</ButtonLink>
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
