"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { bookingView, reportEvidence, reportsForAdmin, repo, type DbState, type ReportOutcome, type ReportRow } from "@/lib/db/repo";
import { Field, Select } from "@/components/ui/field";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState } from "@/components/ui/surface";
import { PageHead, ReasonDialog, useFlash } from "@/components/organizer/kit";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { AdminScreen, type AdminCtx } from "./admin-screen";
import { EvidenceBlock } from "./evidence";

/**
 * Reports and disputes as one simple list: open first (oldest at the top, the
 * first is "Next up" with the one orange Resolve), each with who reported,
 * what (a listing, or a short booking summary), and the reason. Resolving
 * needs a note, which the reporter receives. Resolved reports keep their notes.
 */
export function AdminReports() {
  return <AdminScreen title="Reports">{(ctx) => <Reports ctx={ctx} />}</AdminScreen>;
}

function Reports({ ctx }: { ctx: AdminCtx }) {
  const { open, resolved } = reportsForAdmin(ctx.db);
  const openSorted = [...open].sort((a, b) => a.report.createdAt.localeCompare(b.report.createdAt));
  const resolvedSorted = [...resolved].sort((a, b) => b.report.createdAt.localeCompare(a.report.createdAt));
  const flash = useFlash();
  const [resolving, setResolving] = useState<ReportRow | null>(null);
  const [outcome, setOutcome] = useState<ReportOutcome>("note");

  // Open ones first, oldest first; then resolved, newest first.
  const rows = [...openSorted, ...resolvedSorted];
  const status = (r: ReportRow) => (r.report.status === "open" ? "Open" : "Resolved");
  const columns: Column<ReportRow>[] = [
    { id: "reporter", header: "From", cell: (r) => r.reporter.name, sort: true },
    { id: "reason", header: "Problem", cell: (r) => <span className="line-clamp-2">{r.report.reason}</span> },
    { id: "filed", header: "Filed", cell: (r) => formatDateTime(r.report.createdAt), sort: true },
    {
      id: "status",
      header: "Status",
      filter: true,
      cell: (r) => (
        <Chip tone={r.report.status === "open" ? "accent" : "ok"} icon={r.report.status === "open" ? "arrow-right" : "check"}>
          {status(r)}
        </Chip>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Reports">
        Problems with a listing or a booking. Resolve each with a note; the person who reported it is notified.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Reports"
        noun="reports"
        rows={rows}
        rowId={(r) => `${r.report.id}:${r.report.status}`}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (r) => `${r.reporter.name} ${r.report.reason} ${r.bookingRef ?? ""}`,
          filterValue: { status },
          sortValue: { reporter: (r) => r.reporter.name, filed: (r) => r.report.createdAt },
          dateOf: (r) => r.report.createdAt,
        }}
        dateLabel="Filed"
        needsAttention={(r) => r.report.status === "open"}
        actions={[
          { id: "resolve", icon: "check", label: (r) => `Open ${r.reporter.name}'s report to resolve`, show: (r) => r.report.status === "open" },
          { id: "view", icon: "eye", label: (r) => `View ${r.reporter.name}'s report` },
        ]}
        empty={
          <EmptyState icon="flag" title="No reports">
            <p>You are notified when one arrives.</p>
          </EmptyState>
        }
        titleOf={(r) => `${r.reporter.name}'s report`}
        render={(r) =>
          r.report.status === "open" ? (
            <ol>
              <ReportCard
                key={r.report.id}
                db={ctx.db}
                row={r}
                first
                onResolve={() => {
                  setOutcome("note");
                  setResolving(r);
                }}
              />
            </ol>
          ) : (
            <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Subject db={ctx.db} row={r} compact />
                  <Chip tone="ok" icon="check">
                    Resolved
                  </Chip>
                </div>
                <p className="mt-1 text-sm text-ink-3">
                  From {r.reporter.name} · <time dateTime={r.report.createdAt} className="tabular">{formatDateTime(r.report.createdAt)}</time>
                </p>
                {isTravelerDispute(r) ? (
                  <>
                    <p className="mt-2 text-[0.9375rem] text-ink-2 [overflow-wrap:anywhere]">
                      <span className="font-semibold text-ink">Traveler:</span> {r.report.reason}
                    </p>
                    <p className="mt-1 text-[0.9375rem] text-ink-2 [overflow-wrap:anywhere]">
                      <span className="font-semibold text-ink">Organizer:</span> {r.report.organizerReply ?? <span className="text-ink-3">No reply</span>}
                      {r.report.organizerReply && r.report.organizerRepliedAt ? (
                        <span className="text-sm text-ink-3">
                          {" "}
                          · <time dateTime={r.report.organizerRepliedAt} className="tabular">{formatDateTime(r.report.organizerRepliedAt)}</time>
                        </span>
                      ) : null}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-[0.9375rem] text-ink-2 [overflow-wrap:anywhere]">
                    <span className="font-semibold text-ink">Reason:</span> {r.report.reason}
                  </p>
                )}
                <p className="mt-1 text-[0.9375rem] text-ink-2 [overflow-wrap:anywhere]">
                  <span className="font-semibold text-ink">Resolution:</span> {r.report.resolution}
                </p>
                <Evidence db={ctx.db} row={r} headingLevel={3} />
            </div>
          )
        }
      />

      <ReasonDialog
        open={resolving !== null}
        onClose={() => setResolving(null)}
        title="Resolve this report"
        description={resolving ? `From ${resolving.reporter.name}` : undefined}
        label="Resolution note"
        hint="Required. The person who reported it receives this note."
        missingMessage="Write what you found and what was done."
        confirmLabel="Resolve report"
        confirmIcon="check"
        confirmVariant="primary"
        onConfirm={(resolution) => {
          if (!resolving) return;
          const r = resolving;
          repo.resolveReport({ adminId: ctx.user.id, reportId: r.report.id, resolution, outcome });
          setResolving(null);
          flash.show(<>Resolved {r.reporter.name}&apos;s report. They were notified with your note.</>);
        }}
      >
        {resolving ? (
          <Field label="Outcome" hint="A refund, warning or suspension is for a report the traveler wins.">
            {(ids) => (
              <Select {...ids} value={outcome} onChange={(e) => setOutcome(e.target.value as ReportOutcome)}>
                <option value="note">Note only</option>
                {resolving.reporter.role === "traveler" ? (
                  <>
                    {resolving.bookingRef && !ctx.db.travelFunds?.some((f) => f.sourceBookingId === resolving.bookingRef) ? <option value="refund">Refund what was paid</option> : null}
                    <option value="warn">Warn the organizer</option>
                    <option value="suspend">Suspend the organizer</option>
                  </>
                ) : null}
              </Select>
            )}
          </Field>
        ) : null}
        {resolving ? (
          <blockquote className="rounded-md border border-line bg-paper px-3 py-2 text-ink [overflow-wrap:anywhere]">{resolving.report.reason}</blockquote>
        ) : null}
      </ReasonDialog>
    </>
  );
}

function ReportCard({ db, row, first, onResolve }: { db: DbState; row: ReportRow; first: boolean; onResolve: () => void }) {
  const r = row.report;
  const id = `rp-${r.id}`;
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", first ? "border-sun/40 shadow-lift" : "border-line")}>
      {first ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={r.bookingId ? "warn" : "neutral"} icon={r.bookingId ? "ticket" : "flag"}>
          {r.bookingId ? "Booking dispute" : "Listing report"}
        </Chip>
      </div>
      <h3 id={id} className="mt-2 text-lg font-bold leading-snug">
        <span className="sr-only">Report from </span>
        {row.reporter.name}
        <span className="block font-sans text-sm font-normal text-ink-3">
          {row.reporter.role === "organizer" ? "Organizer" : "Traveler"} · {row.reporter.email} ·{" "}
          <time dateTime={r.createdAt} className="font-mono tabular">
            {formatDateTime(r.createdAt)}
          </time>
        </span>
      </h3>
      <div className="mt-3 rounded-md bg-paper-2 px-3 py-2.5">
        <Subject db={db} row={row} />
      </div>
      {isTravelerDispute(row) ? (
        <div className="mt-3 space-y-3">
          <Side label="Traveler" who={row.reporter.name}>
            <blockquote className="mt-0.5 whitespace-pre-wrap text-ink">{r.reason}</blockquote>
          </Side>
          <Side label="Organizer" who={row.trip?.organizer.brand}>
            {r.organizerReply ? (
              <>
                <blockquote className="mt-0.5 whitespace-pre-wrap text-ink">{r.organizerReply}</blockquote>
                {r.organizerRepliedAt ? (
                  <p className="mt-1 text-sm text-ink-3">
                    Replied{" "}
                    <time dateTime={r.organizerRepliedAt} className="font-mono tabular">
                      {formatDateTime(r.organizerRepliedAt)}
                    </time>
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-0.5 text-ink-2">No reply yet. You can still resolve it now.</p>
            )}
          </Side>
        </div>
      ) : (
        <>
          <p className="mt-3 text-sm font-semibold text-ink-3">Reason</p>
          <blockquote className="mt-0.5 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{r.reason}</blockquote>
        </>
      )}
      <Evidence db={db} row={row} />
      <div className="mt-4">
        <Button variant={first ? "primary" : "secondary"} className="max-sm:w-full" onClick={onResolve} aria-haspopup="dialog">
          <Icon name="check" size={18} />
          Resolve<span className="sr-only"> {row.reporter.name}&apos;s report</span>
        </Button>
      </div>
    </li>
  );
}

/** Read-only proof for a booking dispute (payments, history, the direct thread). Listing reports have none, so nothing shows. */
function Evidence({ db, row, headingLevel }: { db: DbState; row: ReportRow; headingLevel?: 3 | 4 }) {
  const evidence = row.report.bookingId ? reportEvidence(db, row.report.id) : null;
  if (!evidence) return null;
  return <EvidenceBlock evidence={evidence} organizer={row.trip?.organizer.brand} headingLevel={headingLevel} />;
}

/** A traveler's dispute about a booking: the organizer may reply once, so the admin sees both sides. */
function isTravelerDispute(row: ReportRow): boolean {
  return !!row.bookingRef && row.reporter.role === "traveler";
}

/** One side of a dispute, named in words (never colour alone). */
function Side({ label, who, children }: { label: string; who?: string; children: ReactNode }) {
  return (
    <section className="border-l-2 border-line-2 pl-3">
      <h4 className="text-sm font-semibold text-ink-3">
        {label}
        {who ? <span className="font-normal"> · {who}</span> : null}
      </h4>
      {children}
    </section>
  );
}

/** What was reported: the listing (public trip page) or a short booking summary. Admins are never sent to traveler-only pages. */
function Subject({ db, row, compact = false }: { db: DbState; row: ReportRow; compact?: boolean }) {
  const v = row.bookingRef ? bookingView(db, row.bookingRef) : null;
  const trip = row.trip;
  const tripLink = trip ? (
    trip.pkg.status === "published" ? (
      <Link href={`/trips/${trip.pkg.id}`} className="font-semibold text-harbor">
        {trip.c.name}
      </Link>
    ) : (
      <span className="font-semibold">{trip.c.name}</span>
    )
  ) : (
    <span className="text-ink-3">A trip that no longer exists</span>
  );

  if (row.bookingRef) {
    return (
      <div className="min-w-0 text-[0.9375rem]">
        <p className="[overflow-wrap:anywhere]">
          Booking <span className="font-mono text-sm tabular">{row.bookingRef}</span>
          {v ? <> · {v.booking.travelerNames[0]}{v.booking.seats > 1 ? ` + ${v.booking.seats - 1}` : ""}</> : null}
        </p>
        <p className="mt-0.5 [overflow-wrap:anywhere]">
          {tripLink}
          {trip ? <span className="font-mono text-sm tabular text-ink-3"> · {formatDateRange(trip.c.startDate, trip.c.endDate)}</span> : null}
        </p>
        {v && !compact ? (
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            <StatusChip kind="booking" status={v.booking.status} />
            <StatusChip kind="payment" status={v.booking.paymentStatus} refund={v.openRefund} />
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="min-w-0 text-[0.9375rem]">
      <p className="[overflow-wrap:anywhere]">
        Listing: {tripLink}
        {trip ? <span className="text-ink-2"> by {trip.organizer.brand}</span> : null}
      </p>
    </div>
  );
}
