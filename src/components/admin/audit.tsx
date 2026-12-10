"use client";

import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { auditTrail, type AuditRow } from "@/lib/db/reporting";
import { formatDateTime } from "@/lib/format";
import { PageHead } from "@/components/organizer/kit";
import { ButtonLink } from "@/components/ui/button";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/shadcn/table";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { AdminScreen, type AdminCtx } from "./admin-screen";
import { auditTitle, pageList, recordHref, sameRecord } from "./audit-view";

/** Who did what, newest first. Read-only. */
export function AdminAudit() {
  return <AdminScreen title="Audit log">{(ctx) => <Audit ctx={ctx} />}</AdminScreen>;
}

const PAGE = 10;

/** Phones and tablets cannot hover for the title, so the full text shows and rows grow. */
const UNCLAMP = "@max-[56rem]/alog:line-clamp-none pointer-coarse:line-clamp-none";

function Audit({ ctx }: { ctx: AdminCtx }) {
  const [query, setQuery] = useState("");
  const [wanted, setPage] = useState(1);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const [view, setView] = useState<{ row: AuditRow; open: boolean } | null>(null);
  const all = auditTrail(ctx.db);
  const rows = all.filter((r) => {
    const text = [auditTitle(r.action), r.who, r.subject, r.ref ?? "", r.note ?? ""].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(wanted, pages);
  const start = (page - 1) * PAGE;
  const shown = rows.slice(start, start + PAGE);

  return (
    <>
      <PageHead title="Audit log">Who did what, newest first: bookings, payments, refunds and admin decisions.</PageHead>

      <Field label="Search the log" hint="A name, trip, reference or action." className="mb-4">
        {(ids) => (
          <Input
            {...ids}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        )}
      </Field>

      <div className="alog-wrap">
        <Table className="alog">
          <TableCaption className="sr-only">Audit log entries, newest first</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">When</TableHead>
              <TableHead scope="col">Action</TableHead>
              <TableHead scope="col">By</TableHead>
              <TableHead scope="col">Trip or subject</TableHead>
              <TableHead scope="col">Reference</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r, i) => (
              <Entry key={`${r.at}-${start + i}`} row={r} onOpen={() => setView({ row: r, open: true })} />
            ))}
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5}>No entries match your search.</TableCell>
              </TableRow>
            ) : null}
            {/* Blank rows keep every page the same height (hidden on phones). */}
            {Array.from({ length: PAGE - Math.max(1, shown.length) }, (_, i) => (
              <TableRow key={`blank-${i}`} className="alog-blank" aria-hidden="true">
                <TableCell colSpan={5} />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Pagination page={page} pages={pages} onPage={setPage}>
        {rows.length ? `${start + 1}–${start + shown.length} of ${rows.length}` : "0 entries"}
      </Pagination>

      {view ? <Record rows={all} row={view.row} open={view.open} onClose={() => setView((v) => v && { ...v, open: false })} /> : null}
    </>
  );
}

const KIND: Record<NonNullable<AuditRow["record"]>, string> = { booking: "Booking", organizer: "Organizer", listing: "Listing", report: "Report" };

/** The id people quote, or the kind of record when an older entry did not keep one. */
const refText = (r: AuditRow) => r.ref ?? (r.record ? KIND[r.record] : null);

function Entry({ row: r, onOpen }: { row: AuditRow; onOpen: () => void }) {
  const title = auditTitle(r.action);
  const ref = refText(r);
  return (
    <TableRow>
      <TableCell className="font-mono text-sm tabular text-ink-3">
        <time dateTime={r.at}>{formatDateTime(r.at)}</time>
      </TableCell>
      <TableCell>
        <span className={cx("font-semibold", r.note ? "line-clamp-1" : "line-clamp-2", UNCLAMP)} title={title}>
          {title}
        </span>
        {r.note ? (
          <span className={cx("line-clamp-2 text-sm text-ink-3", UNCLAMP)} title={r.note}>
            {r.note}
          </span>
        ) : null}
      </TableCell>
      <TableCell data-label="By">
        <span className={cx("line-clamp-2 min-w-0", UNCLAMP)} title={r.who}>
          {r.who}
        </span>
      </TableCell>
      <TableCell data-label={r.record === "organizer" ? "Subject" : "Trip"}>
        <span className={cx("line-clamp-2 min-w-0", UNCLAMP)} title={r.subject}>
          {r.subject}
        </span>
      </TableCell>
      <TableCell data-label="Reference" className="ref">
        {ref ? (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onOpen}
            className="min-h-(--target-size) min-w-0 cursor-pointer rounded-sm text-left font-mono text-sm font-medium text-harbor-ink underline underline-offset-[3px] [overflow-wrap:anywhere] hover:decoration-2"
          >
            {ref}
          </button>
        ) : (
          <span className="text-ink-3">
            —<span className="sr-only">no reference</span>
          </span>
        )}
      </TableCell>
    </TableRow>
  );
}

/** Read-only: one entry, the rest of that record's history, and the way to the record. */
function Record({ rows, row, open, onClose }: { rows: AuditRow[]; row: AuditRow; open: boolean; onClose: () => void }) {
  const href = recordHref(row);
  const others = sameRecord(rows, row);
  const kind = row.record ? KIND[row.record] : "Entry";
  const facts: [string, ReactNode][] = [
    ["When", <time key="at" dateTime={row.at} className="font-mono tabular">{formatDateTime(row.at)}</time>],
    ["Action", <b key="action">{auditTitle(row.action)}</b>],
    ["By", row.who],
    [row.record === "organizer" ? "Subject" : "Trip", row.subject],
  ];
  if (row.note) facts.push(["Note", row.note]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        <span className="[overflow-wrap:anywhere]">
          {kind} {row.ref ? <span className="font-mono">{row.ref}</span> : null}
        </span>
      }
      description={row.subject}
      footer={
        href ? (
          <ButtonLink href={href} variant="primary" block onClick={onClose}>
            Go to record
          </ButtonLink>
        ) : undefined
      }
    >
      <h3 className="text-sm font-semibold text-ink-3">This entry</h3>
      <dl className="divide-y divide-line">
        {facts.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4 py-2.5">
            <dt className="flex-none text-ink-3">{term}</dt>
            <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      {others.length ? (
        <>
          <h3 className="mt-4 text-sm font-semibold text-ink-3">
            Same {kind.toLowerCase()} (<span className="font-mono tabular">{others.length}</span>)
          </h3>
          <ul className="divide-y divide-line">
            {others.map((r, i) => (
              <li key={`${r.at}-${i}`} className="py-2.5">
                <p className="font-semibold">{auditTitle(r.action)}</p>
                <p className="text-sm text-ink-3 [overflow-wrap:anywhere]">
                  <time dateTime={r.at} className="font-mono tabular">{formatDateTime(r.at)}</time>, {r.who}
                </p>
                {r.note ? <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">{r.note}</p> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Sheet>
  );
}

const PAGE_BUTTON = "btn btn-quiet btn-sm min-h-11 min-w-0 px-1 aria-disabled:cursor-default aria-disabled:opacity-40 sm:min-w-11 sm:px-3";

const PHONE = "(width < 40rem)";
const watchPhone = (onChange: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
};

/**
 * Previous, numbers and Next are always there. The ends use aria-disabled so a
 * keyboard user who reaches one keeps their focus.
 */
function Pagination({ page, pages, onPage, children }: { page: number; pages: number; onPage: (p: number) => void; children: string }) {
  const step = (to: number, label: string, className: string) => {
    const off = to < 1 || to > pages;
    return (
      <button type="button" className={cx(PAGE_BUTTON, className)} aria-disabled={off || undefined} onClick={() => (off ? null : onPage(to))}>
        {label}
      </button>
    );
  };
  // Phones show the numbers first. The order is changed in the DOM, not with CSS, so Tab follows what is seen.
  const phone = useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);
  const previous = <Fragment key="previous">{step(page - 1, "Previous", "justify-self-start max-sm:px-4")}</Fragment>;
  const next = <Fragment key="next">{step(page + 1, "Next", "justify-self-end max-sm:px-4")}</Fragment>;
  const numbers = (
    <ul key="numbers" className="col-span-2 flex justify-center sm:gap-1">
      {pageList(page, pages).map((p) =>
        typeof p === "number" ? (
          <li key={p} className="flex-1 max-sm:max-w-12 sm:flex-none">
            <button
              type="button"
              className={cx(PAGE_BUTTON, "w-full font-mono tabular aria-[current=page]:border-line-3 aria-[current=page]:bg-harbor-wash")}
              aria-current={p === page ? "page" : undefined}
              aria-label={`Page ${p}`}
              onClick={() => onPage(p)}
            >
              {p}
            </button>
          </li>
        ) : (
          <li key={p} aria-hidden="true" className="grid flex-1 place-items-center text-ink-3 max-sm:max-w-12 sm:w-11 sm:flex-none">
            …
          </li>
        ),
      )}
    </ul>
  );
  return (
    <div className="mt-3 grid gap-2">
      <p role="status" className="font-mono text-sm tabular text-ink-3">
        {children}
      </p>
      {/* Phones: numbers on their own row, Previous and Next at the two ends under them. */}
      <nav aria-label="Pages" className="grid w-full grid-cols-2 gap-y-1 max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] sm:flex sm:w-auto sm:gap-1 sm:justify-self-end">
        {phone ? [numbers, previous, next] : [previous, numbers, next]}
      </nav>
    </div>
  );
}
