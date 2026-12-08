"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { bookingView, organizerDisputes, repo, type DbState, type ReportRow } from "@/lib/db/repo";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Field, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { OrganizerScreen, PageHead, errorText, type OrgCtx } from "./kit";

const MAX = 1000;

/**
 * Booking disputes travelers filed about this organizer's trips. The organizer
 * gives their side once, before the admin resolves it. Open first (unanswered,
 * oldest at the top; the first one still waiting for a reply is "Next up" with the one orange
 * Send), resolved below with the admin's resolution.
 */
export function OrganizerDisputes() {
  return <OrganizerScreen title="Disputes">{(ctx) => <Disputes ctx={ctx} />}</OrganizerScreen>;
}

function Disputes({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerDisputes(ctx.db, ctx.user.id);
  // Waiting for your reply first, then oldest.
  const open = rows
    .filter((r) => r.report.status === "open")
    .sort((a, b) => Number(!!a.report.organizerReply) - Number(!!b.report.organizerReply) || a.report.createdAt.localeCompare(b.report.createdAt));
  const resolved = rows.filter((r) => r.report.status === "resolved");
  const nextUpId = open.find((r) => !r.report.organizerReply)?.report.id ?? null;

  return (
    <>
      <PageHead title="Disputes">
        When a joiner disputes a booking, you can give your side once. An admin reads both sides, then resolves it.
      </PageHead>

      {rows.length === 0 ? (
        <EmptyState icon="flag" title="No disputes about your bookings">
          <p>If a joiner reports a problem with a booking, it shows here and you are notified.</p>
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="do-h">
            <h2 id="do-h" className="mb-3 text-xl font-bold">
              Open <span className="font-mono text-base font-semibold tabular text-ink-3">{open.length}</span>
            </h2>
            {open.length === 0 ? (
              <p className="text-ink-3">Nothing open. Resolved disputes are below.</p>
            ) : (
              <ol className="grid gap-4 xl:grid-cols-2 xl:items-start">
                {open.map((r) => (
                  <DisputeCard key={r.report.id} db={ctx.db} row={r} organizerId={ctx.user.id} nextUp={r.report.id === nextUpId} />
                ))}
              </ol>
            )}
          </section>

          {resolved.length > 0 ? (
            <section aria-labelledby="dr-h" className="mt-10">
              <h2 id="dr-h" className="mb-3 text-xl font-bold">
                Resolved <span className="font-mono text-base font-semibold tabular text-ink-3">{resolved.length}</span>
              </h2>
              <ul className="grid gap-4 xl:grid-cols-2 xl:items-start">
                {resolved.map((r) => (
                  <DisputeCard key={r.report.id} db={ctx.db} row={r} organizerId={ctx.user.id} nextUp={false} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}

function DisputeCard({ db, row, organizerId, nextUp }: { db: DbState; row: ReportRow; organizerId: string; nextUp: boolean }) {
  const r = row.report;
  const v = row.bookingRef ? bookingView(db, row.bookingRef) : null;
  const id = `dp-${r.id}`;
  const isOpen = r.status === "open";
  const replied = !!r.organizerReply;
  const traveler = row.reporter.name;
  const [justSent, setJustSent] = useState(false);
  const replyRef = useRef<HTMLDivElement>(null);

  // After sending, the form leaves; focus lands on the reply that replaced it.
  useEffect(() => {
    if (justSent && replied) replyRef.current?.focus();
  }, [justSent, replied]);

  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card p-4 shadow-paper sm:p-5", nextUp ? "border-sun/40 shadow-lift" : "border-line")}>
      {nextUp ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={id} className="min-w-0 text-lg font-bold leading-snug">
          <span className="sr-only">Dispute about </span>
          {row.trip ? row.trip.c.name : "A trip that no longer exists"}
          {row.trip ? (
            <span className="block font-mono text-sm font-normal tabular text-ink-3">{formatDateRange(row.trip.c.startDate, row.trip.c.endDate)}</span>
          ) : null}
        </h3>
        {!isOpen ? (
          <Chip tone="ok" icon="check">
            Resolved
          </Chip>
        ) : replied ? (
          <Chip tone="info" icon="clock">
            With the admin
          </Chip>
        ) : (
          <Chip tone="accent" icon="arrow-right">
            Your turn
          </Chip>
        )}
      </div>

      {/* Booking summary, linked to the organizer's own page: never to traveler-only pages. */}
      <div className="mt-3 rounded-md bg-paper-2 px-3 py-2.5 text-[0.9375rem]">
        <p>
          {v ? (
            <span className="font-semibold">
              {v.booking.travelerNames[0]}
              {v.booking.seats > 1 ? <span className="font-normal text-ink-2"> + {v.booking.seats - 1}</span> : null}
            </span>
          ) : (
            <span className="text-ink-3">Booking no longer found</span>
          )}
          {row.bookingRef ? (
            <span className="text-ink-2">
              {" "}
              · Booking <span className="font-mono text-sm tabular">{row.bookingRef}</span>
            </span>
          ) : null}
        </p>
        {v ? (
          <p className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <StatusChip kind="booking" status={v.booking.status} />
            <Link href={`/organizer/departures/${v.booking.packageId}`} className="inline-flex min-h-11 items-center font-semibold text-harbor-ink underline pointer-fine:min-h-0">
              See the departure
            </Link>
          </p>
        ) : null}
      </div>

      <div className="mt-4">
        <p className="text-sm text-ink-3">
          <span className="font-semibold">{traveler}&apos;s reason</span> · filed{" "}
          <time dateTime={r.createdAt} className="whitespace-nowrap font-mono tabular">
            {formatDateTime(r.createdAt)}
          </time>
        </p>
        <blockquote className="mt-0.5 whitespace-pre-wrap text-ink">{r.reason}</blockquote>
      </div>

      {replied ? (
        <div ref={replyRef} tabIndex={-1} className="mt-4 scroll-mt-4 rounded-md border border-line bg-paper px-3.5 py-2.5 focus:outline-none">
          {justSent ? (
            <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ok">
              <Icon name="check" size={16} />
              Reply sent
            </p>
          ) : null}
          <p className="text-sm text-ink-3">
            <span className="font-semibold">Your reply</span>
            {r.organizerRepliedAt ? (
              <>
                {" "}
                · sent{" "}
                <time dateTime={r.organizerRepliedAt} className="whitespace-nowrap font-mono tabular">
                  {formatDateTime(r.organizerRepliedAt)}
                </time>
              </>
            ) : null}
          </p>
          <blockquote className="mt-0.5 whitespace-pre-wrap text-ink">{r.organizerReply}</blockquote>
          {isOpen ? (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-2">
              <Icon name="info" size={16} className="mt-0.5 flex-none text-ink-3" />
              An admin will read both sides.
            </p>
          ) : null}
        </div>
      ) : isOpen ? (
        <ReplyForm reportId={r.id} organizerId={organizerId} traveler={traveler} primary={nextUp} onSent={() => setJustSent(true)} />
      ) : (
        <p className="mt-4 text-sm text-ink-3">You did not reply before it was resolved.</p>
      )}

      {!isOpen ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm font-semibold text-ink-3">Admin&apos;s resolution</p>
          <p className="mt-0.5 whitespace-pre-wrap text-ink">{r.resolution}</p>
        </div>
      ) : null}
    </li>
  );
}

function ReplyForm({
  reportId,
  organizerId,
  traveler,
  primary,
  onSent,
}: {
  reportId: string;
  organizerId: string;
  traveler: string;
  primary: boolean;
  onSent: () => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<{ text: string; n: number } | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const count = text.trim().length;

  // Every failed send moves focus to the message, so it is read even when it repeats.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    try {
      repo.replyToReport({ reportId, organizerId, text });
      onSent();
    } catch (err) {
      setError((prev) => ({ text: errorText(err), n: (prev?.n ?? 0) + 1 }));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="mt-4 space-y-3">
      <Field
        label={
          <>
            Your side<span className="sr-only"> of {traveler}&apos;s dispute</span>
          </>
        }
        hint={
          <>
            You can reply once, and it can&apos;t be edited after you send it. At least 10 characters.
            <span className="mt-0.5 block whitespace-nowrap font-mono tabular">
              {count} / {MAX.toLocaleString("en-PH")}
            </span>
          </>
        }
      >
        {(ids) => (
          <Textarea
            {...ids}
            aria-describedby={[error ? errorId : null, ids["aria-describedby"]].filter(Boolean).join(" ") || undefined}
            aria-invalid={error ? true : undefined}
            rows={4}
            maxLength={MAX}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
          />
        )}
      </Field>
      {error ? (
        <div ref={errorRef} tabIndex={-1} id={errorId} role="alert" className="scroll-mt-4 focus:outline-none">
          <Notice key={error.n} tone="danger" icon="alert" title="Not sent">
            {error.text}
          </Notice>
        </div>
      ) : null}
      <Button type="submit" variant={primary ? "primary" : "secondary"} className="max-sm:w-full">
        <Icon name="chat" size={18} />
        Send your reply<span className="sr-only"> to {traveler}&apos;s dispute</span>
      </Button>
    </form>
  );
}
