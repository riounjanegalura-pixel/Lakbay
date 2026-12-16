"use client";

import Link from "next/link";
import { adminOverview, adminReceipts, adminRefundWork, payoutRows, pendingListings, reportsForAdmin } from "@/lib/db/repo";
import { lakbayMoney } from "@/lib/db/reporting";
import { Money } from "@/components/ui/surface";
import { ButtonLink } from "@/components/ui/button";
import { PrintButton, PrintReport, totalsTable, trendTables, type ReportTable } from "@/components/ui/print-report";
import { formatDateRange, formatPeso } from "@/lib/format";
import { slotsTaken } from "@/lib/db/rules";
import { Icon } from "@/components/ui/icon";
import { Trends } from "@/components/ui/trends";
import { PageHead } from "@/components/organizer/kit";
import { TodayLine, WaitingOnYou, type QueueSpec } from "@/components/organizer/overview";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/**
 * The admin's first glance: the queues that have something waiting (the
 * empty ones fold into one quiet line), then plain totals. The tiles and the one
 * orange action share one order: money someone is waiting on (receipts, refunds and late payments to decide),
 * then reports, organizers (their listings are blocked until verified), listings,
 * and last the payouts that are ready to release.
 */
export function AdminOverview() {
  return <AdminScreen title="Overview">{(ctx) => <Overview ctx={ctx} />}</AdminScreen>;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const ago = (iso: string, now: Date) => {
  const mins = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  return h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
};

function Overview({ ctx }: { ctx: AdminCtx }) {
  const ov = adminOverview(ctx.db);
  const listings = pendingListings(ctx.db);
  const newCount = listings.filter((l) => l.kind === "new").length;
  const editCount = listings.length - newCount;
  const open = reportsForAdmin(ctx.db).open;
  const oldestReport = [...open].sort((a, b) => a.report.createdAt.localeCompare(b.report.createdAt))[0];

  const receipts = adminReceipts(ctx.db);
  // Refunds to approve or send, and late payments waiting for a decision: both are money someone waits on.
  const refundWork = adminRefundWork(ctx.db);
  const oldestRefund = refundWork.oldest;
  const money = lakbayMoney(ctx.db, ctx.now);
  const payouts = payoutRows(ctx.db, ctx.now).held.filter((p) => !p.refusal);

  const primary =
    receipts.length > 0 ? (
      <ButtonLink href="/admin/receipts" variant="primary">
        Check {plural(receipts.length, "receipt", "receipts")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : refundWork.count > 0 ? (
      <ButtonLink href="/admin/refunds" variant="primary">
        {refundWork.late > 0 ? `Decide ${plural(refundWork.late, "late payment", "late payments")}` : `Handle ${plural(refundWork.refunds, "refund", "refunds")}`}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : ov.reportsOpen > 0 ? (
      <ButtonLink href="/admin/reports" variant="primary">
        Resolve {plural(ov.reportsOpen, "report", "reports")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : ov.organizersPending > 0 ? (
      <ButtonLink href="/admin/organizers" variant="primary">
        Verify {plural(ov.organizersPending, "organizer", "organizers")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : ov.listingsPending > 0 ? (
      <ButtonLink href="/admin/listings" variant="primary">
        Review {plural(ov.listingsPending, "listing", "listings")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : payouts.length > 0 ? (
      <ButtonLink href="/admin/payouts" variant="primary">
        Release {plural(payouts.length, "payout", "payouts")}
        <Icon name="arrow-right" size={18} />
      </ButtonLink>
    ) : undefined;

  const queues: QueueSpec[] = [
    // Payments confirm themselves. This is only for a receipt uploaded before that.
    ...(receipts.length ? [
    {
      key: "receipts",
      href: "/admin/receipts",
      icon: "receipt",
      label: "Receipts to check",
      count: receipts.length,
      baseline: receipts[0] ? <>oldest <span className="font-mono tabular">{ago(receipts[0].payment.submittedAt, ctx.now)}</span> ago</> : null,
    },
    ] satisfies QueueSpec[] : []),
    {
      key: "refunds",
      href: "/admin/refunds",
      icon: "refund",
      label: "Refunds waiting",
      count: refundWork.count,
      baseline: oldestRefund ? (
        <>
          {refundWork.late > 0 ? `${plural(refundWork.late, "late payment", "late payments")} to decide · ` : null}oldest <span className="font-mono tabular">{ago(oldestRefund, ctx.now)}</span> ago
        </>
      ) : null,
    },
    {
      key: "reports",
      href: "/admin/reports",
      icon: "flag",
      label: "Open reports",
      count: ov.reportsOpen,
      baseline: oldestReport ? <>oldest <span className="font-mono tabular">{ago(oldestReport.report.createdAt, ctx.now)}</span> ago</> : null,
    },
    {
      key: "organizers",
      href: "/admin/organizers",
      icon: "shield",
      label: "Organizers to verify",
      count: ov.organizersPending,
      baseline: ov.organizersPending ? "documents sent" : null,
    },
    {
      key: "listings",
      href: "/admin/listings",
      icon: "list",
      label: "Listings to approve",
      count: ov.listingsPending,
      baseline: ov.listingsPending ? [newCount ? `${newCount} new` : null, editCount ? `${plural(editCount, "edit", "edits")}` : null].filter(Boolean).join(" · ") : null,
    },
    { key: "payouts", href: "/admin/payouts", icon: "wallet", label: "Payouts to release", count: payouts.length, baseline: null },
  ];

  const report: ReportTable[] = [
    totalsTable("Summary", [["Users", ov.users], ["Published trips", ov.publishedTrips], ["Seats held or booked", ov.seatsHeld]]),
    totalsTable("Money", [["Held by Lakbay", formatPeso(money.held)], ["Ready to release", money.ready], ["Released this month", formatPeso(money.releasedThisMonth)], ["Fees this month", formatPeso(money.feeThisMonth)]]),
    { heading: "Waiting on you", columns: ["Queue", "Waiting"], rows: queues.map((q) => [q.label, q.count]) },
    ...trendTables(ctx.db, ctx.now),
    {
      heading: "Published trips",
      columns: ["Trip", "Organizer", "Dates", "Seats taken"],
      rows: ctx.db.packages
        .filter((p) => p.status === "published")
        .sort((a, b) => a.content.startDate.localeCompare(b.content.startDate))
        .map((p) => [p.content.name, ctx.db.organizers.find((o) => o.userId === p.organizerId)?.brand ?? "Organizer", formatDateRange(p.content.startDate, p.content.endDate), `${slotsTaken(ctx.db.bookings, ctx.db.payments, p.id)} of ${p.content.totalSlots}`]),
    },
  ];

  return (
    <PrintReport title="Lakbay admin overview" audience={`Lakbay administrator, ${ctx.user.name}`} now={ctx.now} tables={report}>
      <PageHead title="Overview" action={<>{primary}<PrintButton /></>}>
        <TodayLine />
      </PageHead>

      <ul className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Held by Lakbay", value: <Money amount={money.held} />, note: plural(money.heldBookings, "booking", "bookings"), href: "/admin/payouts" },
          { label: "Ready to release", value: money.ready, note: "Past the refund window", href: "/admin/payouts" },
          { label: "Released this month", value: <Money amount={money.releasedThisMonth} />, note: "To organizers", href: "/admin/payouts" },
          { label: "Fees this month", value: <Money amount={money.feeThisMonth} />, note: "Lakbay's 10%", href: "/admin/payouts" },
        ].map((t) => (
          <li key={t.label} className="min-w-0">
            <Link href={t.href} className="card-click flex h-full flex-col gap-1 rounded-lg border border-line bg-card p-3 no-underline shadow-paper sm:p-4">
              <span className="text-sm font-semibold text-ink-2">{t.label}</span>
              <span className="font-mono text-xl font-semibold tabular text-ink [overflow-wrap:anywhere] sm:text-2xl">{t.value}</span>
              <span className="text-xs text-ink-3 sm:text-sm">{t.note}</span>
            </Link>
          </li>
        ))}
      </ul>

      <WaitingOnYou id="aq-h" queues={queues} />

      <Trends db={ctx.db} now={ctx.now} className="mt-10" />

      <section aria-labelledby="at-h" className="mt-10">
        <h2 id="at-h" className="mb-3 text-xl font-bold">
          On Lakbay
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Total label="Users" value={ov.users} href="/admin/users" linkLabel="All users" />
          <Total label="Published trips" value={ov.publishedTrips} href="/trips" linkLabel="See trips" />
          <Total label="Seats held or booked" value={ov.seatsHeld} />
        </dl>
      </section>
    </PrintReport>
  );
}

function Total({ label, value, href, linkLabel }: { label: string; value: number; href?: string; linkLabel?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-paper p-3.5 sm:p-4">
      <dt className="text-sm font-semibold leading-tight text-ink-2">{label}</dt>
      <dd className="font-mono text-2xl font-semibold leading-none tabular">{value}</dd>
      {href ? (
        <dd className="mt-auto pt-1 print:hidden">
          <Link href={href} className="-my-2 inline-flex min-h-11 items-center text-sm font-semibold text-harbor">
            {linkLabel}
          </Link>
        </dd>
      ) : null}
    </div>
  );
}
