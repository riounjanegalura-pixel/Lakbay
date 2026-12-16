"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  disputesAwaitingReply,
  organizerOverdue,
  organizerOverview,
  organizerThreads,
  moneySummary,
  minimumStatus,
  organizerReceipts,
  organizerRefundTurns,
  organizerRefunds,
  organizerRequests,
} from "@/lib/db/repo";
import { formatDateRange, formatPeso } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { PrintButton, PrintReport, totalsTable, trendTables, type ReportTable } from "@/components/ui/print-report";
import { cx } from "@/components/ui/cx";
import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Bento, Tile } from "@/components/ui/bento";
import { SeatsChart } from "@/components/ui/seats-chart";
import { seatsByDeparture } from "@/lib/db/reporting";
import { Trends } from "@/components/ui/trends";
import { useNow } from "@/components/ui/use-now";
import { OrganizerScreen, PageHead, SlotsMeter, VERIFICATION, ViabilityChip, manilaToday, useCreatePackage, type OrgCtx } from "./kit";
import { inProgressLine, quietQueuesLine, visibleQueues } from "./queue-rules";
import { threadsAwaitingReply } from "./messages";

/**
 * The organizer's first glance: what is waiting on them (only the queues
 * with something in them), the money, what is coming up (departures and their slots),
 * and one line on what is still in progress (admin review, drafts). One
 * orange action: the most urgent queue.
 */
export function OrganizerOverview() {
  return <OrganizerScreen title="Overview">{(ctx) => <Overview ctx={ctx} />}</OrganizerScreen>;
}

const ago = (iso: string, now: Date) => {
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  return h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
};

function Overview({ ctx }: { ctx: OrgCtx }) {
  const { db, user, org, now } = ctx;
  const ov = organizerOverview(db, user.id);
  const create = useCreatePackage(user.id);
  if (!ov) return null;
  const requests = organizerRequests(db, user.id);
  const receipts = organizerReceipts(db, user.id);
  const refunds = organizerRefundTurns(organizerRefunds(db, user.id).open);
  const overdue = organizerOverdue(db, user.id);
  const disputes = disputesAwaitingReply(db, user.id);
  const unanswered = threadsAwaitingReply(organizerThreads(db, user.id), user.id);
  const toDecide = refunds.filter((r) => r.refund.status === "requested").length;
  const toSend = refunds.length - toDecide;
  const today = manilaToday(now);
  const upcoming = ov.upcoming.filter((p) => p.pkg.content.startDate >= today).sort((a, b) => a.pkg.content.startDate.localeCompare(b.pkg.content.startDate));
  const seats = seatsByDeparture(db, user.id, now).slice(0, 5);
  const swaps = requests.filter((r) => r.kind === "swap").length;
  const verified = org.verification === "verified";
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const primaryIsNew = !swaps && !refunds.length && !disputes && !unanswered && (verified || org.verification === "pending");
  const primary =
    swaps > 0 ? (
      <ButtonLink href="/organizer/requests" variant="primary">
        Answer {plural(swaps, "joiner change", "joiner changes")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : refunds.length > 0 ? (
      <ButtonLink href="/organizer/refunds" variant="primary">
        Handle {plural(refunds.length, "refund", "refunds")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : disputes > 0 ? (
      <ButtonLink href="/organizer/disputes" variant="primary">
        Reply to {plural(disputes, "dispute", "disputes")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : unanswered > 0 ? (
      <ButtonLink href="/organizer/messages" variant="primary">
        Answer {plural(unanswered, "message", "messages")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : !verified && org.verification !== "pending" ? (
      <ButtonLink href="/organizer/settings#verification" variant="primary">
        Upload documents
      </ButtonLink>
    ) : (
      <Button variant="primary" onClick={create}>
        <Icon name="plus" size={18} />
        New package
      </Button>
    );

  const queues: QueueSpec[] = [
    {
      key: "requests",
      href: "/organizer/requests",
      icon: "users",
      label: "Joiner changes",
      count: swaps,
      baseline: null,
    },
    {
      key: "refunds",
      href: "/organizer/refunds",
      icon: "refund",
      label: "Refund requests",
      count: refunds.length,
      baseline: refunds.length ? [toDecide ? `${toDecide} to decide` : null, toSend ? `${toSend} to send` : null].filter(Boolean).join(" · ") : null,
    },
    {
      key: "disputes",
      href: "/organizer/disputes",
      icon: "flag",
      label: "Disputes to reply to",
      count: disputes,
      baseline: null,
    },
    {
      key: "messages",
      href: "/organizer/messages",
      icon: "chat",
      label: "Unanswered messages",
      count: unanswered,
      baseline: null,
    },
    {
      key: "overdue",
      href: "/organizer/requests",
      icon: "alert",
      label: "Overdue balances",
      count: overdue.length,
      baseline: overdue.length ? "past the due date" : null,
      overdue: true,
    },
  ];
  const inProgress = inProgressLine(ov.inReview, ov.drafts);
  const money = moneySummary(db, user.id);
  const totals = [
    { label: "Collected", amount: money.collected, href: "/organizer/receipts", note: "Payments Lakbay verified, less refunds sent and Lakbay credit given" },
    { label: "Released", amount: money.released, href: "/organizer/departures", note: "Net payouts sent after 10% platform fee" },
    { label: "Still to collect", amount: money.toCollect, href: "/organizer/departures", note: "Balances of confirmed joiners" },
    {
      label: "Refunds to send",
      amount: money.toRefund,
      href: "/organizer/refunds",
      note: money.refundsToDecide ? `Plus ${formatPeso(money.refundsToDecide)} waiting for your decision` : "Approved, on bookings already paid out to you",
    },
  ];

  const report: ReportTable[] = [
    totalsTable("Money", totals.map((t): [string, string] => [t.label, formatPeso(t.amount)])),
    { heading: "Waiting on you", columns: ["Queue", "Waiting"], rows: queues.map((q) => [q.label, q.count]) },
    {
      heading: "Upcoming departures",
      columns: ["Trip", "Dates", "Seats taken", "Minimum to run"],
      rows: seatsByDeparture(db, user.id, now).map((d) => [d.name, formatDateRange(d.startDate, d.endDate), `${d.taken} of ${d.total}`, d.min ?? "None"]),
    },
    ...trendTables(db, now, user.id),
  ];

  return (
    <PrintReport title="Organizer overview" audience={org.brand.trim() ? `${org.brand.trim()}, ${user.name}` : user.name} now={now} tables={report}>
      <PageHead title="Overview" action={<>{primary}<PrintButton /></>}>
        <TodayLine />
      </PageHead>

      {!verified ? (
        <Notice tone={org.verification === "rejected" ? "danger" : org.verification === "pending" ? "info" : "warn"} icon={VERIFICATION[org.verification].icon} title={VERIFICATION[org.verification].label} className="mb-6">
          <p>
            {VERIFICATION[org.verification].detail}
            {org.verification === "rejected" && org.verificationNote ? <> Admin note: {org.verificationNote}</> : null}{" "}
            <Link href="/organizer/settings#verification" className="font-semibold text-harbor-ink underline">
              {org.verification === "pending" ? "See your documents" : "Go to verification"}
            </Link>
          </p>
        </Notice>
      ) : null}

      <section aria-labelledby="money-h" className="mb-8">
        <h2 id="money-h" className="mb-3 text-xl font-bold">
          Money
        </h2>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {totals.map((t) => (
            <li key={t.label} className="min-w-0">
              <Link href={t.href} className="card-click flex h-full flex-col gap-1 rounded-lg border border-line bg-card p-3 no-underline shadow-paper sm:p-4">
                <span className="text-sm font-semibold text-ink-2">{t.label}</span>
                <Money amount={t.amount} className="text-xl font-semibold text-ink [overflow-wrap:anywhere] sm:text-2xl" />
                <span className="text-xs text-ink-3 sm:text-sm">{t.note}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-ink-3">Counted from receipts Lakbay verified. Lakbay holds the money until it releases it to you.</p>
      </section>

      <WaitingOnYou id="queues-h" queues={queues} />
      {receipts.length > 0 ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-ink-2">
          <Icon name="receipt" size={16} className="mt-0.5 flex-none text-ink-3" />
          <span>
            {plural(receipts.length, "receipt is", "receipts are")} with Lakbay for checking, the oldest sent{" "}
            <span className="font-mono tabular">{ago(receipts[0].payment.submittedAt, now)}</span> ago.{" "}
            <Link href="/organizer/receipts" className="whitespace-nowrap font-semibold text-harbor-ink underline print:hidden">
              See receipts
            </Link>
          </span>
        </p>
      ) : null}

      <Trends db={db} now={now} organizerId={user.id} className="mt-10" />

      <Bento className="mt-8">
      <Tile id="seats-h" title="Seats filled" className="lg:col-span-5 lg:self-start">
        {seats.length ? <SeatsChart rows={seats} /> : <p className="text-ink-3">Seats show here once a package is published.</p>}
      </Tile>
      <section aria-labelledby="up-h" className="min-w-0 lg:col-span-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="up-h" className="text-xl font-bold">
            Upcoming departures
          </h2>
          {upcoming.length ? (
            <Link href="/organizer/departures" className="inline-flex min-h-11 items-center font-semibold text-harbor print:hidden">
              All departures
            </Link>
          ) : null}
        </div>
        {upcoming.length === 0 ? (
          <EmptyState icon="departures" title="No departures coming up" as="h3">
            <p>Published packages show here with their slots. {verified ? "Start one from Packages." : "You can draft packages now and publish them once verified."}</p>
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-paper">
            {upcoming.slice(0, 5).map((p) => (
              <li key={p.pkg.id}>
                <Link href={`/organizer/departures/${p.pkg.id}`} className="block px-4 py-3.5 no-underline hover:bg-paper sm:px-5">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{p.pkg.content.name}</span>
                    <span className="text-sm tabular text-ink-2">{formatDateRange(p.pkg.content.startDate, p.pkg.content.endDate)}</span>
                  </span>
                  <SlotsMeter taken={p.taken} total={p.pkg.content.totalSlots} className="mt-2" />
                  {p.swaps > 0 || p.pkg.pendingEdit || minimumStatus(p.pkg, db.bookings, db.payments).min !== null ? (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      <ViabilityChip status={minimumStatus(p.pkg, db.bookings, db.payments)} />
                      {p.swaps > 0 ? (
                        <Chip tone="accent" icon="users">
                          {p.swaps} joiner {p.swaps === 1 ? "change" : "changes"} waiting
                        </Chip>
                      ) : null}
                      {p.pkg.pendingEdit ? (
                        <Chip tone="warn" icon="clock">
                          Edit waiting for admin
                        </Chip>
                      ) : null}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {inProgress || !primaryIsNew ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 print:hidden">
            {inProgress ? (
              <p className="flex min-w-0 items-start gap-2 text-sm text-ink-2">
                <Icon name="clock" size={16} className="mt-0.5 flex-none text-ink-3" />
                <span>
                  {inProgress}{" "}
                  <Link href="/organizer/packages" className="font-semibold whitespace-nowrap text-harbor-ink underline">
                    Open packages
                  </Link>
                </span>
              </p>
            ) : null}
            {!primaryIsNew ? (
              <Button variant="secondary" className="max-sm:w-full sm:ml-auto" onClick={create}>
                <Icon name="plus" size={18} />
                New package
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>
      </Bento>
    </PrintReport>
  );
}

/** Today's date under an overview title, "Wed Dec 2 2026", in the data face (Manila time, follows the demo clock). */
export function TodayLine() {
  const now = useNow();
  // Nothing until the clock is ready, so the server and first client render match; the line box is reserved.
  if (!now) return <p aria-hidden="true" className="h-6" />;
  const tz = { timeZone: "Asia/Manila" } as const;
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...tz, ...o }).format(now);
  const short = `${part({ weekday: "short" })} ${part({ month: "short" })} ${part({ day: "numeric" })} ${part({ year: "numeric" })}`;
  const long = new Intl.DateTimeFormat("en-PH", { ...tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now);
  const iso = new Intl.DateTimeFormat("en-CA", tz).format(now);
  return (
    <p className="h-6 font-mono text-sm tabular text-ink-3">
      <span className="sr-only">Today is {long}</span>
      <time dateTime={iso} aria-hidden="true">
        {short}
      </time>
    </p>
  );
}

export type QueueSpec = { key: string } & Parameters<typeof QueueTile>[0];

/**
 * "Waiting on you": a tile only for a queue with something in it, in the
 * order given (most urgent first). Empty queues fold into one quiet line;
 * when nothing waits at all, one calm sentence replaces the tiles.
 */
export function WaitingOnYou({ id, queues }: { id: string; queues: QueueSpec[] }) {
  const { shown, quiet } = visibleQueues(queues);
  const quietLine = quietQueuesLine(quiet.map((q) => q.label));
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-xl font-bold">
        Waiting on you
      </h2>
      {shown.length ? (
        <>
          {/* Container-aware: as many 9rem-or-wider columns as fit, so labels wrap between words at any rail width. */}
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3" style={{ maxWidth: `${shown.length * 22}rem` }}>
            {shown.map(({ key, ...tile }) => (
              <QueueTile key={key} {...tile} />
            ))}
          </ul>
          {quietLine ? <CalmLine className="mt-3">{quietLine}</CalmLine> : null}
        </>
      ) : (
        <CalmLine>You are all caught up. Nothing is waiting on you.</CalmLine>
      )}
    </section>
  );
}

function CalmLine({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cx("flex items-start gap-2 text-sm text-ink-2", className)}>
      <Icon name="check" size={16} className="mt-0.5 flex-none text-ok" />
      <span>{children}</span>
    </p>
  );
}

/**
 * One queue with something waiting (WaitingOnYou shows only those): label, the
 * count as the big number, "Your turn" (the traveler side's words for whose move
 * it is), "Expires soon" or "Overdue", and one baseline.
 */
export function QueueTile({
  href,
  icon,
  label,
  count,
  baseline,
  urgent,
  overdue,
}: {
  href: string;
  icon: IconName;
  label: string;
  count: number;
  baseline: ReactNode;
  urgent?: boolean;
  overdue?: boolean;
}) {
  return (
    <li className="min-w-0">
      <Link
        href={href}
        className={cx(
          "card-click flex h-full flex-col gap-1 rounded-lg border bg-card p-3.5 no-underline shadow-paper sm:p-4",
          overdue ? "border-danger/35" : "border-harbor/30",
        )}
      >
        <span className="flex items-center justify-between gap-2 text-ink-2">
          <span className="min-w-0 text-sm font-semibold leading-tight [overflow-wrap:break-word]">{label}</span>
          <Icon name={icon} size={18} className="flex-none text-ink-3" />
        </span>
        <span className="font-mono text-3xl font-semibold tabular leading-none text-ink">{count}</span>
        <span className="mt-auto flex min-h-6 flex-wrap items-center gap-1.5 pt-1 text-sm text-ink-3 [overflow-wrap:break-word]">
          {overdue ? (
            <Chip tone="danger" icon="alert">
              Overdue
            </Chip>
          ) : (
            <Chip tone={urgent ? "warn" : "accent"} icon={urgent ? "clock" : "arrow-right"}>
              {urgent ? "Expires soon" : "Your turn"}
            </Chip>
          )}
          <span>{baseline}</span>
        </span>
      </Link>
    </li>
  );
}
