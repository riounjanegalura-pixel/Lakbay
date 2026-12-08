"use client";

import { useState } from "react";
import { payoutRows, repo } from "@/lib/db/repo";
import { formatDate, formatPeso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { PageHead, errorText, useFlash } from "@/components/organizer/kit";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/** The money Lakbay holds, booking by booking. Releasing only records it. */
export function AdminPayouts() {
  return <AdminScreen title="Payouts">{(ctx) => <Payouts ctx={ctx} />}</AdminScreen>;
}

function Payouts({ ctx }: { ctx: AdminCtx }) {
  const { held, released } = payoutRows(ctx.db, ctx.now);
  const flash = useFlash();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <PageHead title="Payouts">
        Lakbay holds every payment. A booking&apos;s money can be released once, after the full-payment date and the refund window, less Lakbay&apos;s 10%. This
        records the release only. Capstone demo: only ₱1 per payment was really received, so never send the amount shown.
      </PageHead>
      {flash.node}
      {error ? (
        <div role="alert" className="mb-4">
          <Notice tone="danger" icon="alert" title="Not released">
            {error}
          </Notice>
        </div>
      ) : null}

      <section aria-labelledby="held-h">
        <h2 id="held-h" className="mb-3 text-xl font-bold">
          Held <span className="font-mono text-base font-semibold tabular text-ink-3">{held.length}</span>
        </h2>
        {held.length === 0 ? (
          <EmptyState icon="wallet" title="Nothing is being held" as="h3">
            <p>Verified payments show up here until they are released.</p>
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-paper">
            {held.map(({ view: v, amount, refusal }) => (
              <li key={v.booking.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                <p className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="font-semibold">{v.trip.c.name}</span>
                  <span className="block text-sm text-ink-2">
                    {v.booking.travelerNames[0]} · to {v.trip.organizer.brand}
                  </span>
                  {refusal ? <span className="block text-sm text-ink-3">{refusal.replace(/\d{4}-\d{2}-\d{2}/, (d) => formatDate(d))}</span> : null}
                </p>
                <div className="flex items-center gap-3">
                  <Money amount={amount} className="font-semibold" />
                  {refusal ? null : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setError(null);
                        try {
                          repo.releasePayout({ adminId: ctx.user.id, bookingId: v.booking.id });
                          flash.show(
                            <>
                              Recorded the release for {v.booking.travelerNames[0]}&apos;s booking: {formatPeso(amount)}, less 10%.
                            </>,
                          );
                        } catch (e) {
                          setError(errorText(e));
                        }
                      }}
                    >
                      <Icon name="check" size={16} />
                      Release<span className="sr-only"> {v.booking.travelerNames[0]}&apos;s booking</span>
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {released.length > 0 ? (
        <section aria-labelledby="done-h" className="mt-10">
          <h2 id="done-h" className="mb-3 text-xl font-bold">
            Released <span className="font-mono text-base font-semibold tabular text-ink-3">{released.length}</span>
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-card shadow-paper">
            {released.map((v) => (
              <li key={v.booking.id} className="px-4 py-3.5 [overflow-wrap:anywhere] sm:px-5">
                <span className="font-semibold">{v.trip.c.name}</span>
                <span className="block text-sm text-ink-2">
                  {v.booking.travelerNames[0]} · <Money amount={v.booking.release!.amount} /> to {v.trip.organizer.brand}, Lakbay kept{" "}
                  <Money amount={v.booking.release!.cut} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
