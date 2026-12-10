"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { bookingTab, chatStatus, currentUser, daysUntil, nowOf, travelerBookings, useDb, type BookingTab, type BookingView, type DbState } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/countdown";
import { cx } from "@/components/ui/cx";
import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { Tabs } from "@/components/ui/tabs";
import { splitDestination } from "@/components/trips/trip-meta";
import { SignInGate } from "@/components/account/session";
import { Pager } from "@/components/ui/pager";
import { usePaged } from "@/lib/list";
import { JourneyMeter, journeyOf } from "./booking-progress";
import { isYourTurn, yourTurnFirst } from "./booking-order";
import { ChatBadge } from "./chat-badge";
import { leavesLabel } from "./leaves";

const TABS: { id: BookingTab; title: string }[] = [
  { id: "pending", title: "Pending" },
  { id: "upcoming", title: "Upcoming" },
  { id: "past", title: "Past" },
  { id: "cancelled", title: "Cancelled" },
];

const EMPTY: Record<BookingTab, { icon: IconName; title: string; body: string }> = {
  pending: {
    icon: "ticket",
    title: "No requests in progress",
    body: "A request waits here while the organizer answers and while you pay. Your slots are held for 24 hours at each step.",
  },
  upcoming: {
    icon: "calendar",
    title: "No confirmed trips yet",
    body: "A booking moves here once Lakbay verifies your first payment.",
  },
  past: { icon: "flag", title: "No past trips yet", body: "Trips move here the day after they end." },
  cancelled: {
    icon: "ban",
    title: "Nothing cancelled",
    body: "Declined requests, expired holds and cancelled bookings show here, with the reason.",
  },
};

function isTab(s: string | null): s is BookingTab {
  return TABS.some((t) => t.id === s);
}

export function BookingList() {
  const db = useDb();
  const router = useRouter();
  const params = useSearchParams();
  const user = db ? currentUser(db) : null;
  const all = db && user ? travelerBookings(db, user.id) : [];
  // Bookings waiting on the traveler (pay, re-upload) come first, soonest deadline first.
  const by = (t: BookingTab) => yourTurnFirst(all.filter((v) => bookingTab(v.booking) === t));
  const fromUrl = params.get("tab");
  const firstWithRows = TABS.find((t) => by(t.id).length > 0)?.id ?? "pending";
  const tab: BookingTab = isTab(fromUrl) ? fromUrl : firstWithRows;
  const go = (t: string) => router.replace(`/bookings?tab=${t}`, { scroll: false });

  return (
    <>
      <header className="mb-5">
        <h1 className="text-3xl font-bold md:text-4xl">My bookings</h1>
        <p className="mt-1 text-ink-2">Every request, what you owe, and who each one is waiting on.</p>
      </header>
      {!db ? (
        <Loading label="Loading bookings">
          <Skeleton className="mb-4 h-11 w-full max-w-md" />
          <div className="space-y-3">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-lg" />
            ))}
          </div>
        </Loading>
      ) : !user ? (
        <SignInGate as="h2" title="Sign in to see your bookings" icon="ticket" next="/bookings">
          Requests, payments and confirmed trips are kept with your account.
        </SignInGate>
      ) : user.role !== "traveler" ? (
        <EmptyState as="h2" icon="user" title="Bookings are for travelers">
          <p>You are signed in as an {user.role}. Sign in as a traveler to see bookings.</p>
        </EmptyState>
      ) : (
        <Tabs
          label="Bookings by status"
          fill
          value={tab}
          onChange={go}
          items={TABS.map((t) => {
            const rows = by(t.id);
            return {
              id: t.id,
              label: (
                <span className="inline-flex flex-col items-center gap-0.5 text-[0.9375rem] sm:flex-row sm:gap-1.5 sm:text-base">
                  {t.title}
                  <span
                    className={cx(
                      "grid h-5 min-w-5 place-items-center rounded-full px-1 font-mono text-xs tabular",
                      rows.length ? "bg-harbor-wash text-harbor-ink" : "bg-paper-2 text-ink-3",
                    )}
                  >
                    {rows.length}
                  </span>
                </span>
              ),
              content:
                rows.length === 0 ? (
                  <EmptyState
                    as="h2"
                    icon={EMPTY[t.id].icon}
                    title={EMPTY[t.id].title}
                    action={
                      t.id === "upcoming" && by("pending").length > 0 ? (
                        <Button variant="secondary" onClick={() => go("pending")}>
                          See {by("pending").length} pending
                        </Button>
                      ) : (
                        <ButtonLink href="/trips" variant={all.length === 0 && (t.id === "pending" || t.id === "upcoming") ? "primary" : "secondary"}>
                          Find a trip
                        </ButtonLink>
                      )
                    }
                  >
                    <p>{EMPTY[t.id].body}</p>
                  </EmptyState>
                ) : (
                  <BookingCards key={t.id} db={db} userId={user.id} rows={rows} />
                ),
            };
          })}
        />
      )}
    </>
  );
}

/**
 * One booking. `next` marks the first booking waiting on the traveler: "Next up", sun border and
 * lift (the organizer queues' pattern), the deadline with its date and time, and the list's one
 * orange button straight to the step.
 */
/** Six cards a page; the pager only shows past that. */
function BookingCards({ db, userId, rows }: { db: DbState; userId: string; rows: BookingView[] }) {
  const paged = usePaged(rows, 6);
  return (
    <>
      <ul className="grid gap-3 xl:grid-cols-2">
        {paged.shown.map((v, i) => (
          <li key={v.booking.id}>
            <BookingRow v={v} now={nowOf(db)} next={paged.page === 1 && i === 0 && isYourTurn(v)} chat={chatStatus(db, userId, `group:${v.booking.packageId}`)} />
          </li>
        ))}
      </ul>
      <Pager page={paged.page} pages={paged.pages} total={paged.total} pageSize={6} noun="bookings" onPage={paged.setPage} />
    </>
  );
}

function BookingRow({ v, now, next = false, chat }: { v: BookingView; now: Date; next?: boolean; chat?: { unread: number; total: number } }) {
  const { booking: b, trip } = v;
  const { place } = splitDestination(trip.c.destination);
  const j = journeyOf(v, now);
  const a = v.nextAction;
  const yours = j.waitingOn === "you";
  // The reschedule reason below only matters while the booking is still alive.
  const terminal = ["declined", "expired", "cancelled"].includes(b.status);
  // A confirmed, fully paid trip says how long until it leaves, not "nothing to do".
  const line = yours && isYourTurn(v) ? `Your turn: ${a.label}` : a.kind === "ready" ? leavesLabel(daysUntil(trip.c.startDate, now)) : j.now;
  const titleId = `booking-${b.id}`;

  return (
    <article
      aria-labelledby={titleId}
      className={cx(
        "card-click h-full rounded-lg border bg-card p-4",
        next ? "border-2 border-sun/60 shadow-lift" : "border-line shadow-paper",
      )}
    >
      {next ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="font-semibold leading-snug">
            <Link href={`/bookings/${b.id}`} className="card-link no-underline">
              {trip.c.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-ink-3">
            {place} · <span className="tabular">{formatDateRange(trip.c.startDate, trip.c.endDate)}</span> · {b.seats}{" "}
            {b.seats === 1 ? "joiner" : "joiners"}
          </p>
        </div>
        <Icon name="chevron-right" size={20} className="mt-0.5 text-ink-3" />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <StatusChip kind="booking" status={b.status} />
        <StatusChip kind="payment" status={b.paymentStatus} refund={v.openRefund} />
        {v.overdue ? (
          <Chip tone="danger" icon="alert">
            Overdue
          </Chip>
        ) : null}
        {chat && chat.total > 0 && (b.status === "confirmed" || b.status === "completed") ? (
          <span className="inline-flex min-h-6 items-center gap-1.5 text-sm text-ink-2">
            <Icon name="chat" size={15} />
            Group chat
            <ChatBadge unread={chat.unread} total={chat.total} />
          </span>
        ) : null}
      </div>
      {b.dateChange?.reason && !terminal && b.status !== "completed" ? (
        <p className="mt-2.5 text-sm text-ink-2 [overflow-wrap:anywhere]">
          <Icon name="calendar" size={15} className="mr-1 inline align-[-2px] text-sun-ink" />
          Rescheduled by {trip.organizer.brand}: {b.dateChange.reason}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-2.5">
        <JourneyMeter journey={j} />
        <p className={cx("min-w-0 flex-1 basis-[14rem] text-sm", yours ? "font-semibold text-ink" : "text-ink-2")}>
          {yours ? <Icon name="arrow-right" size={15} className="mr-1 inline align-[-2px] text-sun-ink" /> : null}
          {line}
          {!next && a.deadline && (a.kind === "pay" || a.kind === "reupload" || a.kind === "wait_organizer") ? (
            <span className="font-normal text-ink-3">
              {" "}
              · <Countdown to={a.deadline} showAbsolute={false} />
            </span>
          ) : null}
        </p>
      </div>
      {next ? (
        <div className="mt-3 grid gap-2.5">
          {a.deadline ? <Countdown to={a.deadline} className="text-sm" /> : null}
          {a.href ? (
            <ButtonLink href={a.href} variant="primary" block>
              {a.label}
            </ButtonLink>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
