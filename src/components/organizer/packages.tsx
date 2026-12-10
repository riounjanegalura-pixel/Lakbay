"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { organizerPackages, repo, type PackageRow } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Sheet } from "@/components/ui/sheet";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { OrganizerScreen, PACKAGE_STATUS, PackageChips, manilaToday, PageHead, errorText, useCreatePackage, type OrgCtx } from "./kit";

/**
 * Packages in groups: in progress (first, because the next step is the
 * organizer's or admin's), published, past, cancelled. This page is about
 * editing and status; slots and joiners live on Departures. Row actions are
 * small outlined/quiet buttons; the screen's one orange button is New package.
 */
export function OrganizerPackages() {
  return <OrganizerScreen title="Packages">{(ctx) => <Packages ctx={ctx} />}</OrganizerScreen>;
}

const nameOf = (r: PackageRow) => r.pkg.content.name.trim() || "Untitled package";

function Packages({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerPackages(ctx.db, ctx.user.id);
  const create = useCreatePackage(ctx.user.id);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PackageRow | null>(null);
  const today = manilaToday(ctx.now);
  // Work in progress first (sent back, drafts, in review), then live trips soonest first, past, cancelled.
  const rank = (r: PackageRow) =>
    r.pkg.status === "rejected" ? 0 : r.pkg.status === "draft" ? 1 : r.pkg.status === "pending_review" ? 2 : r.pkg.status === "cancelled" ? 5 : r.pkg.content.endDate >= today ? 3 : 4;
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b) || a.pkg.content.startDate.localeCompare(b.pkg.content.startDate));
  const status = (r: PackageRow) => PACKAGE_STATUS[r.pkg.status].label;
  const destination = (r: PackageRow) => r.pkg.content.destination || "No destination yet";

  const duplicate = (r: PackageRow) => {
    setError(null);
    try {
      const id = repo.duplicatePackage({ packageId: r.pkg.id, organizerId: ctx.user.id });
      router.push(`/organizer/packages/${id}?copied=1`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const columns: Column<PackageRow>[] = [
    {
      id: "package",
      header: "Package",
      sort: true,
      cell: (r) => (
        <>
          {nameOf(r)}
          {r.pkg.status === "rejected" && r.pkg.reviewNote ? <span className="block text-sm font-normal text-danger">Admin note: {r.pkg.reviewNote}</span> : null}
          {r.pkg.status === "published" && !r.pkg.pendingEdit && r.pkg.reviewNote ? (
            <span className="block text-sm font-normal text-ink-2">Edit sent back. Admin note: {r.pkg.reviewNote}</span>
          ) : null}
          {r.pkg.status === "cancelled" && r.pkg.cancelReason ? <span className="block text-sm font-normal text-ink-2">Cancelled: {r.pkg.cancelReason}</span> : null}
        </>
      ),
    },
    { id: "destination", header: "Destination", cell: destination, sort: true, filter: true },
    { id: "price", header: "Price per seat", cell: (r) => <Money amount={r.pkg.content.pricePerSeat} />, align: "right", sort: true },
    {
      id: "departs",
      header: "Departs",
      sort: true,
      cell: (r) => (r.pkg.content.startDate && r.pkg.content.endDate ? formatDateRange(r.pkg.content.startDate, r.pkg.content.endDate) : "Dates not set"),
    },
    {
      id: "status",
      header: "Status",
      filter: true,
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <PackageChips pkg={r.pkg} />
          {r.pendingRequests > 0 ? (
            <Chip tone="accent" icon="inbox">
              {r.pendingRequests} {r.pendingRequests === 1 ? "request" : "requests"} waiting
            </Chip>
          ) : null}
        </span>
      ),
    },
  ];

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
        One package is one dated departure. To run a trip again, duplicate it and set new dates.
      </PageHead>

      {ctx.org.suspended ? (
        <Notice tone="danger" icon="ban" title="Your account is suspended" className="mb-5">
          Reason: {ctx.org.suspended.reason.replace(/[.\s]+$/, "")}. Travelers can&apos;t see your trips.
        </Notice>
      ) : null}

      {error ? (
        <div role="alert" className="mb-5">
          <Notice tone="danger" icon="alert" title="Not duplicated">
            {error}
          </Notice>
        </div>
      ) : null}

      <DataTable
        label="Packages"
        noun="packages"
        rows={sorted}
        rowId={(r) => r.pkg.id}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (r) => `${nameOf(r)} ${destination(r)}`,
          filterValue: { destination, status },
          sortValue: { package: nameOf, destination, price: (r) => r.pkg.content.pricePerSeat, departs: (r) => r.pkg.content.startDate },
        }}
        needsAttention={(r) => r.pkg.status === "rejected"}
        actions={[
          { id: "edit", icon: "file", label: (r) => `Open ${nameOf(r)}` },
          { id: "duplicate", icon: "copy", label: (r) => `Duplicate ${nameOf(r)}` },
          { id: "delete", icon: "x", label: (r) => `Delete ${nameOf(r)}`, show: (r) => r.pkg.status === "draft" || r.pkg.status === "rejected" },
        ]}
        onOpen={(r, action) => (action === "duplicate" ? duplicate(r) : action === "delete" ? setDeleting(r) : router.push(`/organizer/packages/${r.pkg.id}`))}
        empty={
          <EmptyState icon="package" title="No packages yet">
            <p>Start a draft with the trip&apos;s name, dates, itinerary and price. You can save it unfinished and come back.</p>
          </EmptyState>
        }
      />

      <Sheet
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `Delete '${nameOf(deleting)}'?` : "Delete draft"}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) repo.deleteDraft({ packageId: deleting.pkg.id, organizerId: ctx.user.id });
                setDeleting(null);
              }}
            >
              Delete draft
            </Button>
          </div>
        }
      >
        <p>This removes the draft for good.</p>
      </Sheet>
    </>
  );
}
