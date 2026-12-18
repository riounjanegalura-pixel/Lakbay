"use client";

import { useEffect, useRef, useState } from "react";
import { SELF_SENT_TICKET, manifest, organizerPackages, repo, ticketRefusal, toCsv, type Booking, type ManifestRow } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatTime } from "@/lib/format";
import { BackTo } from "@/components/bookings/booking-frame";
import { Button } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { OrganizerScreen, PageHead, type OrgCtx } from "./kit";
import { errorText } from "./kit";
import { TicketSend } from "./ticket-send";
import { eligibleIds, peopleText, problemsOf, pruneSelection, selectState, sentCount, toggleAll, toggleBooking, withoutSent, type SendResult } from "./ticket-select";

/** The printed list a coordinator carries: who is going, who to call, who still owes. */
export function PassengerList({ id }: { id: string }) {
  return <OrganizerScreen title="Passenger list">{(ctx) => <List ctx={ctx} id={id} />}</OrganizerScreen>;
}

const PAID: Partial<Record<ManifestRow["paymentStatus"], string>> = {
  fully_paid: "Fully paid",
  partially_paid: "Partially paid",
  receipt_submitted: "Receipt to check",
  receipt_rejected: "Receipt rejected",
  refund_requested: "Refund requested",
};

const shortDay = (iso: string) => formatDate(iso, { month: "short", day: "numeric" });

/** Whether this booking's transport ticket went out. Only on screen: the printed list stays plain. */
function TicketStatus({ ticket, refusal, bookingId, organizerId, touch, actions = true }: { ticket: Booking["ticket"]; refusal: string | null; bookingId: string; organizerId: string; touch?: boolean; actions?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const run = (fn: () => void, message: string) => {
    setError(null);
    try {
      fn();
      setDone(message);
    } catch (err) {
      setDone(null);
      setError(errorText(err));
    }
  };
  // Quiet and small; a 44px target on the phone list.
  const quiet = `btn btn-quiet btn-sm ${touch ? "min-h-11" : ""}`;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {ticket ? (
        <>
          <span>
            {ticket.fileName === SELF_SENT_TICKET ? "Sent by you" : "Sent"} {shortDay(ticket.sentAt)}
          </span>
          {ticket.claimedAt ? (
            <Chip tone="ok" icon="check">
              Claimed
            </Chip>
          ) : actions ? (
            <button type="button" className={quiet} onClick={() => run(() => repo.markTicketClaimed({ bookingId, organizerId }), "Marked claimed.")}>
              Mark claimed
            </button>
          ) : null}
        </>
      ) : (
        <>
          <span className="text-ink-3">{refusal ?? "Not sent"}</span>
          {refusal === null && actions ? (
            <button
              type="button"
              className={quiet}
              onClick={() => run(() => repo.markTicketSent({ bookingId, organizerId, fileName: SELF_SENT_TICKET }), "Recorded as sent by you.")}
            >
              I sent it myself
            </button>
          ) : null}
        </>
      )}
      {error ? (
        <span role="alert" className="basis-full text-sm text-danger">
          {error}
        </span>
      ) : null}
      {done ? (
        <span role="status" className="basis-full text-sm text-ok">
          {done}
        </span>
      ) : null}
    </span>
  );
}

/** A tick box whose "some selected" state is shown as a dash. */
function SelectAll({ state, onChange, label, className }: { state: ReturnType<typeof selectState>; onChange: (on: boolean) => void; label: string; className: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return <input ref={ref} type="checkbox" className={className} checked={state === "all"} onChange={(e) => onChange(e.target.checked)} aria-label={label} />;
}

function List({ ctx, id }: { ctx: OrgCtx; id: string }) {
  // Who gets the ticket, by booking: the ticket goes to the person who booked, not to each joiner.
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [outcome, setOutcome] = useState<SendResult[] | null>(null);
  // A booking that can no longer get a ticket drops out of the selection, so it does not come back ticked if it regains eligibility.
  const stillEligible = pruneSelection(selected, eligibleIds(manifest(ctx.db, id).rows, (b) => ticketRefusal(ctx.db, b, ctx.user.id)));
  if (stillEligible.size !== selected.size) setSelected(stillEligible);
  const row = organizerPackages(ctx.db, ctx.user.id).find((r) => r.pkg.id === id);
  if (!row) {
    return (
      <>
        <BackTo href="/organizer/departures" label="Departures" />
        <EmptyState as="h1" icon="departures" title="Departure not found">
          <p>It may belong to another organizer, or it was removed.</p>
        </EmptyState>
      </>
    );
  }
  const c = row.pkg.content;
  const { rows, unconfirmedSeats, totalBalance } = manifest(ctx.db, id);
  const refusalOf = (bookingId: string) => ticketRefusal(ctx.db, bookingId, ctx.user.id);
  const bookingOf = (bookingId: string) => ctx.db.bookings.find((b) => b.id === bookingId);
  const nameOfBooking = (bookingId: string) => rows.find((r) => r.bookingId === bookingId)?.bookedBy ?? bookingId;
  const eligible = eligibleIds(rows, refusalOf);
  // A payment may change while the page is open: only a booking that can still get a ticket counts.
  const chosen = pruneSelection(selected, eligible);
  const chosenIds = eligible.filter((b) => chosen.has(b));
  const allState = selectState(chosen, eligible);
  const pick = (bookingId: string, on: boolean) => {
    setOutcome(null);
    setSelected((prev) => toggleBooking(prev, bookingId, on));
  };
  const pickAll = (on: boolean) => {
    setOutcome(null);
    setSelected((prev) => toggleAll(prev, eligible, on));
  };
  const dates = formatDateRange(c.startDate, c.endDate);
  const meet = `${c.meetingPoint}${c.callTime ? `, call time ${formatTime(c.callTime)}` : ""}`;

  const download = () => {
    const table = [
      ["No.", "Name", "Age", "Booked by", "Phone", "Emergency contact", "Emergency phone", "Payment", "Balance (PHP)", "Booking", "Present"],
      ...rows.map((r) => [r.no, r.name, r.age ?? "", r.bookedBy, r.phone, r.emergencyName, r.emergencyPhone, PAID[r.paymentStatus] ?? r.paymentStatus, r.balance ?? "", r.bookingId, r.present ? "Yes" : ""]),
    ];
    // The byte order mark makes Excel read names like "Peñaflor" correctly.
    const url = URL.createObjectURL(new Blob(["\uFEFF" + toCsv(table)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `passenger-list-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${c.startDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="print-area">
      <div className="print:hidden">
        <BackTo href={`/organizer/departures/${id}`} label="Departure" />
      </div>
      <div className="report-doc hidden print:block">
        <div className="report-band">
          <p className="report-brand">Lakbay</p>
          <p>Group travel bookings</p>
        </div>
      </div>
      <PageHead title="Passenger list">
        <span className="block font-semibold text-ink">{c.name}</span>
        <span className="block">
          <span className="font-mono tabular">{dates}</span> · {c.destination}
        </span>
        <span className="block">Meeting point: {meet}</span>
      </PageHead>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-2">
          <span className="font-mono font-semibold tabular text-ink">{rows.length}</span> confirmed {rows.length === 1 ? "joiner" : "joiners"} ·{" "}
          <span role="status" className="font-semibold text-ink">
            {rows.filter((r) => r.present).length} present
          </span>{" "}
          · balance to collect{" "}
          <Money amount={totalBalance} className="font-semibold" />
          {unconfirmedSeats ? ` · ${unconfirmedSeats} more not yet confirmed, so not listed` : ""}
        </p>
        {rows.length ? (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {chosenIds.length ? (
              <span role="status" className="sr-only">
                {peopleText(chosenIds.length)} selected
              </span>
            ) : null}
            <Button variant="secondary" size="sm" onClick={download}>
              <Icon name="download" size={16} />
              Export CSV
            </Button>
            <TicketSend
              bookingIds={chosenIds}
              passengers={chosenIds.length === 1 ? bookingOf(chosenIds[0])?.travelerNames ?? [] : []}
              mixedGroup={chosenIds.length > 1 && chosenIds.some((id) => (bookingOf(id)?.travelerNames.length ?? 0) > 1)}
              booker={chosenIds.length === 1 ? nameOfBooking(chosenIds[0]) : ""}
              organizerId={ctx.user.id}
              organizerEmail={ctx.user.email}
              attached={c.ticketFile}
              onSent={(results) => setSelected((prev) => withoutSent(prev, results))}
              onFinished={(results) => setOutcome(results)}
            />
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Icon name="printer" size={16} />
              Print
            </Button>
          </div>
        ) : null}
      </div>

      {outcome ? (
        <div className="mb-4 space-y-3 print:hidden">
          {sentCount(outcome) ? (
            <p role="status" className="text-sm font-semibold text-ok">
              {outcome.length === 1 && outcome[0].ticketCount ? `${outcome[0].ticketCount} tickets emailed together to ${nameOfBooking(outcome[0].bookingId)}.` : `Ticket emailed to ${peopleText(sentCount(outcome))}.`}
            </p>
          ) : null}
          {sentCount(outcome) < outcome.length ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Not sent to everyone">
                <ul className="list-disc space-y-0.5 pl-5">
                  {problemsOf(outcome, nameOfBooking).map((p) => (
                    <li key={p.bookingId}>
                      {p.name}: {p.reason}
                    </li>
                  ))}
                </ul>
              </Notice>
            </div>
          ) : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState icon="users" title="No confirmed joiners yet" as="h2">
          <p>Joiners appear here once Lakbay verifies their payment.</p>
        </EmptyState>
      ) : (
        <>
        {/* Narrow columns (phones, tablets): the table would hide contacts and balances past the right edge. */}
        <div className="@container">
        <div className="mb-2 flex items-center gap-3 px-3 text-sm text-ink-2 @3xl:hidden print:hidden">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <SelectAll state={allState} onChange={pickAll} label="Select all to send a ticket" className="size-6 flex-none" />
            <span>{eligible.length ? "Select all to send a ticket" : "No one can get a ticket yet"}</span>
          </label>
        </div>
        <ul aria-label="Passengers" className="divide-y divide-line rounded-lg border border-line bg-card @3xl:hidden print:hidden">
          {rows.map((r) => {
            const refusal = refusalOf(r.bookingId);
            return (
            <li key={`${r.bookingId}-${r.no}`} className="px-3 py-3">
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  className="size-6 flex-none"
                  checked={r.present}
                  onChange={(e) => repo.setCheckIn({ bookingId: r.bookingId, organizerId: ctx.user.id, index: r.index, present: e.target.checked })}
                  aria-label={`${r.name} is present`}
                />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="font-semibold">{r.name}</span>
                  <span className="block text-sm text-ink-3">
                    {[r.age === null || r.age === undefined ? null : `Age ${r.age}`, r.name !== r.bookedBy ? `with ${r.bookedBy}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
              <div className="pl-9 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <StatusChip kind="payment" status={r.paymentStatus} />
                  {r.balance ? (
                    <span>
                      Owes <Money amount={r.balance} className="font-semibold" />
                    </span>
                  ) : null}
                </p>
                <p>
                  <Phone label="Call" number={r.phone} />
                </p>
                <p>
                  <Phone label={`Emergency: ${r.emergencyName || "—"}`} number={r.emergencyPhone} />
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <label className={`flex min-h-11 items-center gap-2 ${refusal ? "cursor-not-allowed text-ink-3" : "cursor-pointer"}`} title={refusal ?? undefined}>
                    <input
                      type="checkbox"
                      className="size-6 flex-none"
                      checked={chosen.has(r.bookingId)}
                      disabled={refusal !== null}
                      onChange={(e) => pick(r.bookingId, e.target.checked)}
                      aria-label={`Send ticket to ${r.bookedBy} for ${r.name}`}
                    />
                    <span>Send ticket</span>
                  </label>
                  <span className="text-ink-2">
                    {bookingOf(r.bookingId)?.ticket || !refusal ? "Ticket: " : ""}<TicketStatus ticket={bookingOf(r.bookingId)?.ticket} refusal={refusal} bookingId={r.bookingId} organizerId={ctx.user.id} touch actions={rows.findIndex((x) => x.bookingId === r.bookingId) === rows.indexOf(r)} />
                  </span>
                </div>
              </div>
            </li>
            );
          })}
        </ul>
        <div className="relative overflow-x-auto rounded-lg border border-line bg-card @max-3xl:hidden print:block! print:overflow-visible print:border-0" tabIndex={0} role="region" aria-label="Passenger table">
          <table className="manifest w-full min-w-[58rem] border-collapse text-left text-sm print:min-w-0">
            <thead>
              <tr className="border-b border-line-2 text-ink-3">
                <th scope="col" className="whitespace-nowrap px-3 py-2 font-semibold print:hidden">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2">
                    <SelectAll state={allState} onChange={pickAll} label="Select all to send a ticket" className="size-5 flex-none" />
                    <span>Send to</span>
                  </label>
                </th>
                {["Present", "Name", "Age", "Contact", "Emergency contact", "Payment", "Balance"].map((h) => (
                  <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
                <th scope="col" className="whitespace-nowrap px-3 py-2 font-semibold print:hidden">
                  Ticket
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const refusal = refusalOf(r.bookingId);
                return (
                <tr key={`${r.bookingId}-${r.no}`} className="border-b border-line align-top last:border-0">
                  <td className="px-3 py-1 print:hidden">
                    <label className={`flex min-h-11 min-w-11 items-center ${refusal ? "cursor-not-allowed" : "cursor-pointer"}`} title={refusal ?? undefined}>
                      <input
                        type="checkbox"
                        className="size-5 flex-none"
                        checked={chosen.has(r.bookingId)}
                        disabled={refusal !== null}
                        onChange={(e) => pick(r.bookingId, e.target.checked)}
                        aria-label={`Send ticket to ${r.bookedBy} for ${r.name}`}
                      />
                    </label>
                  </td>
                  <td className="px-3 py-1">
                    {/* A real tick box on screen; on paper it prints as a box to mark (ticked if already checked in). */}
                    <label className="flex min-h-11 min-w-11 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 flex-none"
                        checked={r.present}
                        onChange={(e) => repo.setCheckIn({ bookingId: r.bookingId, organizerId: ctx.user.id, index: r.index, present: e.target.checked })}
                        aria-label={`${r.name} is present`}
                      />
                      <span className="font-mono tabular text-ink-3">{r.no}</span>
                    </label>
                  </td>
                  <th scope="row" className="px-3 py-2 font-semibold [overflow-wrap:anywhere]">
                    {r.name}
                    {r.name !== r.bookedBy ? <span className="block font-normal text-ink-3">with {r.bookedBy}</span> : null}
                  </th>
                  <td className="px-3 py-2 font-mono tabular">{r.age ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono tabular">{r.phone || "—"}</td>
                  <td className="px-3 py-2">
                    {r.emergencyName || "—"}
                    {r.emergencyPhone ? <span className="block whitespace-nowrap font-mono tabular">{r.emergencyPhone}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className="print:hidden">
                      <StatusChip kind="payment" status={r.paymentStatus} />
                    </span>
                    <span className="hidden print:inline">{PAID[r.paymentStatus] ?? r.paymentStatus}</span>
                  </td>
                  <td className="px-3 py-2">{r.balance === null ? <span className="text-ink-3">see {r.bookedBy}</span> : <Money amount={r.balance} />}</td>
                  <td className="px-3 py-2 print:hidden">
                    <TicketStatus ticket={bookingOf(r.bookingId)?.ticket} refusal={refusal} bookingId={r.bookingId} organizerId={ctx.user.id} actions={rows.findIndex((x) => x.bookingId === r.bookingId) === rows.indexOf(r)} />
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </div>
        </>
      )}
    </div>
  );
}

function Phone({ label, number }: { label: string; number: string }) {
  if (!number) return <span className="text-ink-3">{label}: no number</span>;
  return (
    <a href={`tel:${number.replace(/\s/g, "")}`} className="inline-flex min-h-11 flex-wrap items-center gap-x-2 text-harbor-ink">
      <span>{label}</span>
      <span className="font-mono tabular font-semibold">{number}</span>
    </a>
  );
}
