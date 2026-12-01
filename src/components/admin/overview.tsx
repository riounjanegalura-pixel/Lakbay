"use client";

import Link from "next/link";
import { adminOverview, pendingListings, reportsForAdmin } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PageHead } from "@/components/organizer/kit";
import { QueueTile } from "@/components/organizer/overview";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/**
 * The admin's first glance: three queues that wait on them, then two plain
 * totals. The one orange action goes to the most urgent queue: open reports
 * first (a traveler or organizer is stuck on a problem now), then organizers
 * (every listing of theirs is blocked until they are verified), then listings.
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

  const primary =
    ov.reportsOpen > 0 ? (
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
    ) : undefined;

  const nothing = ov.reportsOpen + ov.organizersPending + ov.listingsPending === 0;

  return (
    <>
      <PageHead title="Overview" action={primary}>
        {nothing ? "Nothing is waiting on you. New documents, listings and reports show up here." : "What is waiting on you, most urgent first."}
      </PageHead>

      <section aria-labelledby="aq-h">
        <h2 id="aq-h" className="mb-3 text-xl font-bold">
          Waiting on you
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          <QueueTile
            href="/admin/reports"
            icon="flag"
            label="Open reports"
            count={ov.reportsOpen}
            baseline={oldestReport ? <>oldest <span className="font-mono tabular">{ago(oldestReport.report.createdAt, ctx.now)}</span> ago</> : null}
          />
          <QueueTile
            href="/admin/organizers"
            icon="shield"
            label="Organizers to verify"
            count={ov.organizersPending}
            baseline={ov.organizersPending ? "documents sent" : null}
          />
          <QueueTile
            href="/admin/listings"
            icon="list"
            label="Listings to approve"
            count={ov.listingsPending}
            baseline={ov.listingsPending ? [newCount ? `${newCount} new` : null, editCount ? `${plural(editCount, "edit", "edits")}` : null].filter(Boolean).join(" · ") : null}
          />
        </ul>
      </section>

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
    </>
  );
}

function Total({ label, value, href, linkLabel }: { label: string; value: number; href?: string; linkLabel?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-paper p-3.5 sm:p-4">
      <dt className="text-sm font-semibold leading-tight text-ink-2">{label}</dt>
      <dd className="font-mono text-2xl font-semibold leading-none tabular">{value}</dd>
      {href ? (
        <dd className="mt-auto pt-1">
          <Link href={href} className="-my-2 inline-flex min-h-11 items-center text-sm font-semibold text-harbor">
            {linkLabel}
          </Link>
        </dd>
      ) : null}
    </div>
  );
}
