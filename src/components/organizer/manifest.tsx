"use client";

import { manifest, organizerPackages, repo, toCsv, type ManifestRow } from "@/lib/db/repo";
import { formatDateRange, formatTime } from "@/lib/format";
import { BackTo } from "@/components/bookings/booking-frame";
import { Button } from "@/components/ui/button";
import { Chip, StatusChip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money } from "@/components/ui/surface";
import { OrganizerScreen, PageHead, type OrgCtx } from "./kit";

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

function List({ ctx, id }: { ctx: OrgCtx; id: string }) {
  const row = organizerPackages(ctx.db, ctx.user.id).find((r) => r.pkg.id === id);
  if (!row) {
    return (
      <>
        <BackTo href="/organizer/departures" label="Departures" />
        <EmptyState as="h1" icon="departures" title="Departure not found">
          <p>It may belong to another organizer, or the sample data was reset.</p>
        </EmptyState>
      </>
    );
  }
  const c = row.pkg.content;
  const { rows, unconfirmedSeats, totalBalance } = manifest(ctx.db, id);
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
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="secondary" size="sm" onClick={download}>
              <Icon name="download" size={16} />
              Export CSV
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Icon name="printer" size={16} />
              Print
            </Button>
          </div>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon="users" title="No confirmed joiners yet" as="h2">
          <p>Joiners appear here once Lakbay verifies their payment.</p>
        </EmptyState>
      ) : (
        <>
        {/* Narrow columns (phones, tablets): the table would hide contacts and balances past the right edge. */}
        <div className="@container">
        <ul aria-label="Passengers" className="divide-y divide-line rounded-lg border border-line bg-card @3xl:hidden print:hidden">
          {rows.map((r) => (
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
                    {[r.age === null || r.age === undefined ? null : `Age ${r.age}`, r.name !== r.bookedBy ? `with ${r.bookedBy}` : null, r.samePerson ? "same person" : null]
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
              </div>
            </li>
          ))}
        </ul>
        <div className="relative overflow-x-auto rounded-lg border border-line bg-card @max-3xl:hidden print:block! print:overflow-visible print:border-0" tabIndex={0} role="region" aria-label="Passenger table">
          <table className="manifest w-full min-w-[46rem] border-collapse text-left text-sm print:min-w-0">
            <thead>
              <tr className="border-b border-line-2 text-ink-3">
                {["Present", "Name", "Age", "Contact", "Emergency contact", "Payment", "Balance"].map((h) => (
                  <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.bookingId}-${r.no}`} className="border-b border-line align-top last:border-0">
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
                    {r.samePerson ? (
                      <span className="mt-1 block">
                        <Chip tone="neutral" icon="user">
                          Same person
                        </Chip>
                      </span>
                    ) : null}
                    {r.name !== r.bookedBy ? <span className="block font-normal text-ink-3">with {r.bookedBy}</span> : null}
                  </th>
                  <td className="px-3 py-2 font-mono tabular">{r.age ?? "—"}</td>
                  <td className="px-3 py-2 font-mono tabular">{r.phone || "—"}</td>
                  <td className="px-3 py-2">
                    {r.emergencyName || "—"}
                    {r.emergencyPhone ? <span className="block font-mono tabular">{r.emergencyPhone}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className="print:hidden">
                      <StatusChip kind="payment" status={r.paymentStatus} />
                    </span>
                    <span className="hidden print:inline">{PAID[r.paymentStatus] ?? r.paymentStatus}</span>
                  </td>
                  <td className="px-3 py-2">{r.balance === null ? <span className="text-ink-3">see {r.bookedBy}</span> : <Money amount={r.balance} />}</td>
                </tr>
              ))}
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
