"use client";

import { useState, type ReactNode } from "react";
import { payoutRows, repo } from "@/lib/db/repo";
import { formatDate, formatPeso } from "@/lib/format";
import { Chip } from "@/components/ui/chip";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { Facts, PageHead, errorText, useFlash } from "@/components/organizer/kit";
import { type Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/** The money Lakbay holds, booking by booking. Releasing only records it. */
export function AdminPayouts() {
  return <AdminScreen title="Payouts">{(ctx) => <Payouts ctx={ctx} />}</AdminScreen>;
}

function Payouts({ ctx }: { ctx: AdminCtx }) {
  const { held, released } = payoutRows(ctx.db, ctx.now);
  const flash = useFlash();
  const [error, setError] = useState<string | null>(null);

  type Row = { id: string; view: (typeof released)[number]; amount: number; status: "Ready to release" | "Held" | "Released"; why?: string };
  // Ready ones first, then still held, then released.
  const rows: Row[] = [
    ...held.map(({ view, amount, refusal }): Row => ({
      id: view.booking.id,
      view,
      amount,
      status: refusal ? "Held" : "Ready to release",
      why: refusal?.replace(/\d{4}-\d{2}-\d{2}/, (d) => formatDate(d)),
    })),
    ...released.map((view): Row => ({ id: view.booking.id, view, amount: view.booking.release!.amount, status: "Released" })),
  ];
  const rank = { "Ready to release": 0, Held: 1, Released: 2 };
  rows.sort((a, b) => rank[a.status] - rank[b.status]);
  const lead = (r: Row) => r.view.booking.travelerNames[0];
  const trip = (r: Row) => r.view.trip.c.name;
  const organizer = (r: Row) => r.view.trip.organizer.brand;

  const release = (r: Row) => {
    setError(null);
    try {
      repo.releasePayout({ adminId: ctx.user.id, bookingId: r.id });
      flash.show(
        <>
          Recorded the release for {lead(r)}&apos;s booking: {formatPeso(r.amount)}, less 10%.
        </>,
      );
    } catch (e) {
      setError(errorText(e));
    }
  };

  const columns: Column<Row>[] = [
    { id: "trip", header: "Trip", cell: trip, sort: true, filter: true },
    { id: "traveler", header: "Traveler", cell: lead, sort: true },
    { id: "organizer", header: "Organizer", cell: organizer, sort: true, filter: true },
    { id: "amount", header: "Amount", cell: (r) => <Money amount={r.amount} />, align: "right", sort: true },
    {
      id: "status",
      header: "Status",
      filter: true,
      cell: (r) => (
        <Chip tone={r.status === "Released" ? "ok" : r.status === "Held" ? "info" : "accent"} icon={r.status === "Released" ? "check" : r.status === "Held" ? "clock" : "arrow-right"}>
          {r.status}
        </Chip>
      ),
    },
  ];

  return (
    <>
      <PageHead title="Payouts">
        Lakbay holds every payment. A booking&apos;s money can be released once, at most 7 days before departure and only after the full-payment date and the refund window, less Lakbay&apos;s 10%. This
        records the release only.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Payouts"
        noun="payouts"
        rows={rows}
        rowId={(r) => `${r.id}:${r.status}`}
        now={ctx.now}
        columns={columns}
        spec={{
          searchText: (r) => `${trip(r)} ${lead(r)} ${organizer(r)}`,
          filterValue: { trip, organizer, status: (r) => r.status },
          sortValue: { trip, traveler: lead, organizer, amount: (r) => r.amount },
        }}
        needsAttention={(r) => r.status === "Ready to release"}
        actions={[
          { id: "release", icon: "check", label: (r) => `Open ${lead(r)}'s booking to release`, show: (r) => r.status === "Ready to release" },
          { id: "view", icon: "eye", label: (r) => `View ${lead(r)}'s payout` },
        ]}
        empty={
          <EmptyState icon="wallet" title="Nothing is being held">
            <p>Verified payments show up here until they are released.</p>
          </EmptyState>
        }
        titleOf={(r) => `${lead(r)}'s payout`}
        render={(r) => (
          <div>
            <Facts
              items={[
                ["Trip", trip(r)],
                ["Organizer", organizer(r)],
                ["Amount", <Money key="a" amount={r.amount} />],
                ...(r.status === "Released" ? [["Lakbay kept", <Money key="c" amount={r.view.booking.release!.cut} />] as [string, ReactNode]] : []),
                ["Status", r.status],
              ]}
            />
            {r.why ? <p className="mt-3 text-ink-2">{r.why}</p> : null}
            {error ? (
              <div role="alert" className="mt-4">
                <Notice tone="danger" icon="alert" title="Not released">
                  {error}
                </Notice>
              </div>
            ) : null}
            {r.status === "Ready to release" ? (
              <Button variant="primary" className="mt-4" onClick={() => release(r)}>
                <Icon name="check" size={18} />
                Release<span className="sr-only"> {lead(r)}&apos;s booking</span>
              </Button>
            ) : null}
          </div>
        )}
      />
    </>
  );
}
