"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { organizerPackages, repo, type PackageRow } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { OrganizerScreen, PackageChips, PageHead, SlotsMeter, errorText, useCreatePackage, type OrgCtx } from "./kit";

/**
 * Packages in three groups: live, in progress, cancelled. Row actions are
 * small outlined/quiet buttons; the screen's one orange button is New package.
 */
export function OrganizerPackages() {
  return <OrganizerScreen title="Packages">{(ctx) => <Packages ctx={ctx} />}</OrganizerScreen>;
}

function Packages({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerPackages(ctx.db, ctx.user.id);
  const create = useCreatePackage(ctx.user.id);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const live = rows.filter((r) => r.pkg.status === "published");
  const working = rows.filter((r) => r.pkg.status === "draft" || r.pkg.status === "rejected" || r.pkg.status === "pending_review");
  const cancelled = rows.filter((r) => r.pkg.status === "cancelled");

  const duplicate = (r: PackageRow) => {
    setError(null);
    try {
      const id = repo.duplicatePackage({ packageId: r.pkg.id, organizerId: ctx.user.id });
      router.push(`/organizer/packages/${id}?copied=1`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <PageHead
        title="Packages"
        action={
          <Button variant="primary" onClick={create}>
            <Icon name="plus" size={18} />
            New package
          </Button>
        }
      >
        One package is one dated departure. To run a trip again, duplicate it and set new dates; the copy goes through admin approval like any new package.
      </PageHead>

      {error ? (
        <div role="alert" className="mb-5">
          <Notice tone="danger" icon="alert" title="Not duplicated">
            {error}
          </Notice>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState icon="package" title="No packages yet">
          <p>Start a draft with the trip&apos;s name, dates, itinerary and price. You can save it unfinished and come back.</p>
        </EmptyState>
      ) : (
        <div className="space-y-10">
          <Group title="Published" rows={live} onDuplicate={duplicate} empty="Nothing is live yet. Submit a draft for admin review to publish it." />
          <Group title="In progress" rows={working} onDuplicate={duplicate} empty="No drafts or packages in review." />
          {cancelled.length ? <Group title="Cancelled" rows={cancelled} onDuplicate={duplicate} empty="" /> : null}
        </div>
      )}
    </>
  );
}

function Group({ title, rows, onDuplicate, empty }: { title: string; rows: PackageRow[]; onDuplicate: (r: PackageRow) => void; empty: string }) {
  const id = `g-${title.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-xl font-bold">
        {title} <span className="font-mono text-base font-semibold tabular text-ink-3">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-ink-3">{empty}</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <PackageItem key={r.pkg.id} row={r} onDuplicate={() => onDuplicate(r)} />
          ))}
        </ul>
      )}
    </section>
  );
}

function PackageItem({ row, onDuplicate }: { row: PackageRow; onDuplicate: () => void }) {
  const { pkg, taken, pendingRequests } = row;
  const c = pkg.content;
  const name = c.name.trim() || "Untitled package";
  const live = pkg.status === "published" || pkg.status === "cancelled";
  const id = `pk-${pkg.id}`;
  return (
    <li aria-labelledby={id} className="flex flex-col rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <h3 id={id} className="min-w-0 flex-[1_1_14rem] text-lg font-bold leading-snug [overflow-wrap:anywhere]">
          <Link href={`/organizer/packages/${pkg.id}`} className="inline-flex min-h-11 min-w-11 items-center no-underline hover:underline pointer-fine:min-h-0 pointer-fine:min-w-0">
            {name}
          </Link>
        </h3>
        <PackageChips pkg={pkg} />
      </div>
      <p className="mt-1 text-sm text-ink-3">
        {c.destination || "No destination yet"} ·{" "}
        <span className="font-mono tabular">{c.startDate && c.endDate ? formatDateRange(c.startDate, c.endDate) : "dates not set"}</span>
      </p>

      {live && c.totalSlots > 0 ? <SlotsMeter taken={taken} total={c.totalSlots} className="mt-3" /> : null}
      {pendingRequests > 0 ? (
        <p className="mt-2">
          <Chip tone="accent" icon="inbox">
            {pendingRequests} {pendingRequests === 1 ? "request" : "requests"} waiting
          </Chip>
        </p>
      ) : null}
      {pkg.status === "rejected" && pkg.reviewNote ? <p className="mt-2 text-sm text-danger">Admin note: {pkg.reviewNote}</p> : null}
      {pkg.status === "published" && !pkg.pendingEdit && pkg.reviewNote ? (
        <p className="mt-2 text-sm text-ink-2">
          <span className="font-semibold text-ink">Edit sent back.</span> Admin note: {pkg.reviewNote}
        </p>
      ) : null}
      {pkg.status === "cancelled" && pkg.cancelReason ? <p className="mt-2 text-sm text-ink-2">Cancelled: {pkg.cancelReason}</p> : null}

      <div className="mt-auto flex flex-wrap gap-2 pt-4">
        <ButtonLink href={`/organizer/packages/${pkg.id}`} variant="secondary" size="sm">
          {pkg.status === "cancelled" ? "View" : "Edit"}
          <span className="sr-only"> {name}</span>
        </ButtonLink>
        {live ? (
          <ButtonLink href={`/organizer/departures/${pkg.id}`} variant="quiet" size="sm">
            <Icon name="users" size={16} />
            Joiners
            <span className="sr-only"> on {name}</span>
          </ButtonLink>
        ) : null}
        <Button variant="quiet" size="sm" onClick={onDuplicate}>
          <Icon name="copy" size={16} />
          Duplicate
          <span className="sr-only"> {name}</span>
        </Button>
      </div>
    </li>
  );
}
