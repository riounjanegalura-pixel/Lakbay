"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { organizersForAdmin, repo, type OrganizerReviewRow } from "@/lib/db/repo";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { ReceiptFile } from "@/components/bookings/receipt-file";
import { Sheet } from "@/components/ui/sheet";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { Facts, PageHead, ReasonDialog, VerificationChip, errorText, useFlash } from "@/components/organizer/kit";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/**
 * Organizer verification. Waiting organizers first, one card each; the first
 * is "Next up" with the screen's one orange Approve, the rest outlined.
 * Send back is quiet and opens a sheet with a required note. Everyone else
 * follows as a plain list with their status chip, suspended ones first.
 */
export function AdminOrganizers() {
  return <AdminScreen title="Organizers">{(ctx) => <Organizers ctx={ctx} />}</AdminScreen>;
}

function Organizers({ ctx }: { ctx: AdminCtx }) {
  const { pending, others } = organizersForAdmin(ctx.db);
  const flash = useFlash();
  const [sendBack, setSendBack] = useState<OrganizerReviewRow | null>(null);
  const [suspending, setSuspending] = useState<OrganizerReviewRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const order = { rejected: 0, unverified: 1, verified: 2, pending: 3 } as const;
  const rest = [...others].sort(
    (a, b) =>
      Number(!!b.organizer.suspended) - Number(!!a.organizer.suspended) ||
      order[a.organizer.verification] - order[b.organizer.verification] ||
      a.organizer.brand.localeCompare(b.organizer.brand),
  );

  const approve = (r: OrganizerReviewRow) => {
    setError(null);
    try {
      repo.reviewOrganizer({ adminId: ctx.user.id, organizerId: r.organizer.userId, approve: true });
      flash.show(<>Verified {r.organizer.brand}. They can now submit packages for review, and they were notified.</>);
    } catch (e) {
      setError({ id: r.organizer.userId, text: errorText(e) });
    }
  };

  const status = (r: OrganizerReviewRow) =>
    r.organizer.suspended ? "Suspended" : { pending: "Waiting", unverified: "No documents", rejected: "Sent back", verified: "Verified" }[r.organizer.verification];
  // The ones waiting for the admin first.
  const rows = [...pending, ...rest];
  const columns: Column<OrganizerReviewRow>[] = [
    { id: "organizer", header: "Organizer", cell: (r) => r.organizer.brand, sort: true },
    { id: "contact", header: "Contact", cell: (r) => `${r.user.name} · ${r.user.email}` },
    { id: "packages", header: "Packages", cell: (r) => r.packages, align: "right", sort: true },
    {
      id: "status",
      header: "Status",
      filter: true,
      cell: (r) => (r.organizer.suspended ? <Chip tone="danger" icon="ban">Suspended</Chip> : <VerificationChip status={r.organizer.verification} />),
    },
  ];

  return (
    <>
      <PageHead title="Organizers">Check each organizer&apos;s government ID and business permit before they can publish trips.</PageHead>
      {flash.node}

      <RecordTable
        label="Organizers"
        noun="organizers"
        rows={rows}
        rowId={(r) => `${r.organizer.userId}:${r.organizer.verification}`}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (r) => `${r.organizer.brand} ${r.user.name} ${r.user.email}`,
          filterValue: { status },
          sortValue: { organizer: (r) => r.organizer.brand, packages: (r) => r.packages },
        }}
        needsAttention={(r) => r.organizer.verification === "pending"}
        actions={[
          { id: "view", icon: "eye", label: (r) => `View ${r.organizer.brand}` },
          { id: "suspend", icon: "ban", label: (r) => `Suspend ${r.organizer.brand}`, show: (r) => r.organizer.verification === "verified" && !r.organizer.suspended },
          { id: "lift", icon: "rotate", label: (r) => `Lift suspension ${r.organizer.brand}`, show: (r) => !!r.organizer.suspended },
        ]}
        onAction={(r, action) => (action === "suspend" || action === "lift" ? (setSuspending(r), true) : false)}
        empty={<EmptyState icon="users" title="No organizers yet" />}
        titleOf={(r) => r.organizer.brand}
        render={(r) =>
          r.organizer.verification === "pending" ? (
            <div>
              <p className="mb-4 flex items-start gap-2 text-sm text-ink-3">
                <Icon name="info" size={16} className="mt-0.5 flex-none" />
                <span>Open each document before you approve.</span>
              </p>
              <ol>
                <PendingCard
                  key={r.organizer.userId}
                  row={r}
                  first
                  error={error?.id === r.organizer.userId ? error.text : null}
                  onApprove={() => approve(r)}
                  onSendBack={() => setSendBack(r)}
                />
              </ol>
            </div>
          ) : (
            <div>
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                  <div className="min-w-0">
                    <p className="font-semibold [overflow-wrap:anywhere]">
                      {r.organizer.verification === "verified" ? (
                        <Link href={`/organizers/${r.organizer.userId}`} className="text-harbor-ink underline">
                          {r.organizer.brand}
                        </Link>
                      ) : (
                        r.organizer.brand
                      )}
                    </p>
                    <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">
                      {r.user.name} · {r.user.email}
                    </p>
                  </div>
                  <VerificationChip status={r.organizer.verification} />
                </div>
                <p className="mt-1.5 text-sm text-ink-3">
                  <span className="font-mono tabular">{r.packages}</span> {r.packages === 1 ? "package" : "packages"}
                  {r.organizer.verification === "unverified" ? " · No documents uploaded yet" : null}
                </p>
                {r.organizer.suspended ? (
                  <p className="mt-1.5 text-sm text-danger">
                    <span className="font-semibold">Suspended:</span> {r.organizer.suspended.reason}
                  </p>
                ) : null}
                {r.organizer.verification === "verified" ? (
                  <Button variant="quiet" size="sm" className="mt-2" onClick={() => setSuspending(r)} aria-haspopup="dialog">
                    <Icon name={r.organizer.suspended ? "rotate" : "ban"} size={16} />
                    {r.organizer.suspended ? "Lift suspension" : "Suspend"}
                    <span className="sr-only"> {r.organizer.brand}</span>
                  </Button>
                ) : null}
                {r.organizer.verification === "rejected" && r.organizer.verificationNote ? (
                  <p className="mt-1.5 text-sm text-ink-2">
                    <span className="font-semibold text-ink">Note sent:</span> {r.organizer.verificationNote}
                  </p>
                ) : null}
            </div>
          )
        }
      />

      <ReasonDialog
        open={suspending !== null}
        onClose={() => setSuspending(null)}
        title={suspending?.organizer.suspended ? "Lift the suspension" : "Suspend this organizer"}
        description={suspending ? `${suspending.organizer.brand} · ${suspending.user.name}` : undefined}
        label="Reason"
        hint="Required. The organizer receives it."
        missingMessage="Write the reason."
        confirmLabel={suspending?.organizer.suspended ? "Lift suspension" : "Suspend"}
        confirmIcon={suspending?.organizer.suspended ? "rotate" : "ban"}
        onConfirm={(reason) => {
          if (!suspending) return;
          const r = suspending;
          const suspended = !r.organizer.suspended;
          repo.setOrganizerSuspended({ adminId: ctx.user.id, organizerId: r.organizer.userId, suspended, reason });
          setSuspending(null);
          flash.show(<>{r.organizer.brand} {suspended ? "is suspended" : "is active again"}. They were notified.</>);
        }}
      >
        <p>
          {suspending?.organizer.suspended
            ? "Their trips show again and can take requests and approvals."
            : "While suspended, their trips are hidden and take no requests or approvals. Confirmed bookings stay."}
        </p>
      </ReasonDialog>

      <ReasonDialog
        open={sendBack !== null}
        onClose={() => setSendBack(null)}
        title="Send back the documents"
        description={sendBack ? `${sendBack.organizer.brand} · ${sendBack.user.name}` : undefined}
        label="What should they fix?"
        hint="Required. The organizer sees it in Business settings and gets a notification."
        missingMessage="Tell the organizer what to fix."
        confirmLabel="Send back"
        confirmIcon="rotate"
        onConfirm={(note) => {
          if (!sendBack) return;
          const r = sendBack;
          repo.reviewOrganizer({ adminId: ctx.user.id, organizerId: r.organizer.userId, approve: false, note });
          setSendBack(null);
          flash.show(<>Sent {r.organizer.brand}&apos;s documents back with your note. They can upload new ones.</>);
        }}
      >
        <p>Their status becomes &ldquo;Documents rejected&rdquo;. They keep their drafts but cannot publish until new documents are verified.</p>
      </ReasonDialog>
    </>
  );
}

function PendingCard({
  row,
  first,
  error,
  onApprove,
  onSendBack,
}: {
  row: OrganizerReviewRow;
  first: boolean;
  error: string | null;
  onApprove: () => void;
  onSendBack: () => void;
}) {
  const o = row.organizer;
  const id = `org-${o.userId}`;
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      {first ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={id} className="min-w-0 text-lg font-bold leading-snug [overflow-wrap:anywhere]">
          {o.brand}
        </h3>
        <VerificationChip status={o.verification} />
      </div>
      <p className="mt-0.5 text-ink-2 [overflow-wrap:anywhere]">
        {row.user.name} · {row.user.email}
      </p>

      <Facts
        className="mt-4 border-t border-line pt-3 sm:grid-cols-2!"
        items={[
          ["Government ID", <FileName key="id" name={o.idDocName} data={o.idDocData} />],
          ["Business permit (DTI or mayor's permit)", <FileName key="p" name={o.permitDocName} data={o.permitDocData} />],
          ...(o.dotDocName ? ([["DOT accreditation (optional)", <FileName key="dot" name={o.dotDocName} data={o.dotDocData} />]] as [ReactNode, ReactNode][]) : []),
        ]}
      />
      {o.bio ? <p className="mt-3 text-sm text-ink-2 [overflow-wrap:anywhere]">{o.bio}</p> : null}

      {error ? (
        <div role="alert" className="mt-4">
          <Notice tone="danger" icon="alert" title="Not verified">
            {error}
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 flex gap-2">
        <Button variant="primary" className="flex-1 sm:flex-none" onClick={onApprove} aria-describedby={`${id}-help`}>
          <Icon name="check" size={18} />
          Approve<span className="sr-only"> {o.brand}</span>
        </Button>
        <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onSendBack} aria-haspopup="dialog">
          Send back<span className="sr-only"> {o.brand}</span>
        </Button>
      </div>
      <p id={`${id}-help`} className="mt-2 text-sm text-ink-3">
        Approving marks {o.brand} verified, so they can submit packages for your review.
      </p>
    </li>
  );
}

function FileName({ name, data }: { name: string | null; data?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!name) return <span className="font-normal text-ink-3">Not uploaded</span>;
  return (
    <span className="inline-flex items-start gap-1.5 font-mono text-sm font-medium">
      <Icon name="file" size={16} className="mt-0.5 flex-none text-ink-3" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
      {data ? (
        <>
          <Button variant="quiet" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
            View<span className="sr-only"> {name}</span>
          </Button>
          <Sheet open={open} onClose={() => setOpen(false)} title="Document" description={name}>
            <ReceiptFile data={data} name={name} alt={`Document ${name}`} />
          </Sheet>
        </>
      ) : null}
    </span>
  );
}
