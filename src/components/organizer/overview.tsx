"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  organizerOverdue,
  organizerOverview,
  organizerReceipts,
  organizerRefunds,
  organizerRequests,
} from "@/lib/db/repo";
import { formatCountdown, formatDateRange } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Icon, type IconName } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { OrganizerScreen, PageHead, SlotsMeter, VERIFICATION, manilaToday, useCreatePackage, type OrgCtx } from "./kit";

/**
 * The organizer's first glance: what is waiting on them (four queues), what
 * is coming up (departures and their slots), and what is still in progress
 * (drafts, admin review). One orange action: the most urgent queue.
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
  const refunds = organizerRefunds(db, user.id).open;
  const overdue = organizerOverdue(db, user.id);
  const toDecide = refunds.filter((r) => r.refund.status === "requested").length;
  const toSend = refunds.length - toDecide;
  const today = manilaToday(now);
  const upcoming = ov.upcoming.filter((p) => p.pkg.content.startDate >= today).sort((a, b) => a.pkg.content.startDate.localeCompare(b.pkg.content.startDate));
  const nextHold = requests[0]?.view.booking.holdExpiresAt;
  const verified = org.verification === "verified";
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  const primaryIsNew = !requests.length && !receipts.length && !refunds.length && (verified || org.verification === "pending");
  const primary =
    requests.length > 0 ? (
      <ButtonLink href="/organizer/requests" variant="primary">
        Answer {plural(requests.length, "request", "requests")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : receipts.length > 0 ? (
      <ButtonLink href="/organizer/receipts" variant="primary">
        Check {plural(receipts.length, "receipt", "receipts")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : refunds.length > 0 ? (
      <ButtonLink href="/organizer/refunds" variant="primary">
        Handle {plural(refunds.length, "refund", "refunds")}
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

  return (
    <>
      <PageHead title="Overview" action={primary}>
        {org.brand}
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

      <section aria-labelledby="queues-h">
        <h2 id="queues-h" className="mb-3 text-xl font-bold">
          Waiting on you
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <QueueTile
            href="/organizer/requests"
            icon="inbox"
            label="Booking requests"
            count={requests.length}
            baseline={nextHold ? <>next expires in <span className="font-mono tabular">{formatCountdown(nextHold, now)}</span></> : null}
            urgent={nextHold ? new Date(nextHold).getTime() - now.getTime() < 6 * 3_600_000 : false}
          />
          <QueueTile
            href="/organizer/receipts"
            icon="receipt"
            label="Receipts to check"
            count={receipts.length}
            baseline={receipts[0] ? <>oldest <span className="font-mono tabular">{ago(receipts[0].payment.submittedAt, now)}</span> ago</> : null}
          />
          <QueueTile
            href="/organizer/refunds"
            icon="refund"
            label="Refund requests"
            count={refunds.length}
            baseline={refunds.length ? [toDecide ? `${toDecide} to decide` : null, toSend ? `${toSend} to send` : null].filter(Boolean).join(" · ") : null}
          />
          <QueueTile
            href="/organizer/departures"
            icon="alert"
            label="Overdue balances"
            count={overdue.length}
            baseline={overdue.length ? "past the due date" : null}
            overdue
          />
        </ul>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="up-h">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="up-h" className="text-xl font-bold">
              Upcoming departures
            </h2>
            {upcoming.length ? (
              <Link href="/organizer/departures" className="inline-flex min-h-11 items-center font-semibold text-harbor">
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
                      <span className="font-mono text-sm tabular text-ink-2">{formatDateRange(p.pkg.content.startDate, p.pkg.content.endDate)}</span>
                    </span>
                    <SlotsMeter taken={p.taken} total={p.pkg.content.totalSlots} className="mt-2" />
                    {p.pendingRequests > 0 || p.pkg.pendingEdit ? (
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {p.pendingRequests > 0 ? (
                          <Chip tone="accent" icon="inbox">
                            {p.pendingRequests} waiting for your answer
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
        </section>

        <section aria-labelledby="pk-h">
          <h2 id="pk-h" className="mb-3 text-xl font-bold">
            Packages in progress
          </h2>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            <QueueTile href="/organizer/packages" icon="file" label="Drafts" count={ov.drafts} baseline={ov.drafts ? "not yet submitted" : null} calm />
            <QueueTile href="/organizer/packages" icon="clock" label="In admin review" count={ov.inReview} baseline={ov.inReview ? "new packages and edits" : null} calm />
          </ul>
          {!primaryIsNew ? (
            <Button variant="secondary" className="mt-3 w-full" onClick={create}>
              <Icon name="plus" size={18} />
              New package
            </Button>
          ) : null}
        </section>
      </div>
    </>
  );
}

/**
 * One queue: label, the count as the big number, and one baseline. Calm at
 * zero; "Your turn" (the traveler side's words for whose move it is) when
 * something is waiting.
 */
export function QueueTile({
  href,
  icon,
  label,
  count,
  baseline,
  urgent,
  overdue,
  calm,
}: {
  href: string;
  icon: IconName;
  label: string;
  count: number;
  baseline: ReactNode;
  urgent?: boolean;
  overdue?: boolean;
  calm?: boolean;
}) {
  const waiting = count > 0;
  return (
    <li className="min-w-0">
      <Link
        href={href}
        className={cx(
          "card-click flex h-full flex-col gap-1 rounded-lg border bg-card p-3.5 no-underline shadow-paper sm:p-4",
          waiting && !calm ? (overdue ? "border-danger/35" : "border-harbor/30") : "border-line",
        )}
      >
        <span className="flex items-center justify-between gap-2 text-ink-2">
          <span className="min-w-0 text-sm font-semibold leading-tight">{label}</span>
          <Icon name={icon} size={18} className="flex-none text-ink-3" />
        </span>
        <span className={cx("font-mono text-3xl font-semibold tabular leading-none", waiting ? "text-ink" : "text-ink-3")}>{count}</span>
        <span className="mt-auto flex min-h-6 flex-wrap items-center gap-1.5 pt-1 text-sm text-ink-3">
          {waiting && !calm ? (
            overdue ? (
              <Chip tone="danger" icon="alert">
                Overdue
              </Chip>
            ) : (
              <Chip tone={urgent ? "warn" : "accent"} icon={urgent ? "clock" : "arrow-right"}>
                {urgent ? "Expires soon" : "Your turn"}
              </Chip>
            )
          ) : null}
          <span>{waiting ? baseline : "Nothing waiting"}</span>
        </span>
      </Link>
    </li>
  );
}
