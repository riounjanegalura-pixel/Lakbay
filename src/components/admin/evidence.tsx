"use client";

import { METHOD } from "@/components/bookings/booking-labels";
import { useState, type ReactNode } from "react";
import type { DisputeEvidence, Payment, Role, TimelineEvent } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { StatusChip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { ReceiptFile, isPicture } from "@/components/bookings/receipt-file";
import { Sheet } from "@/components/ui/sheet";
import { Money } from "@/components/ui/surface";
import { Timeline, type TimelineItem } from "@/components/ui/timeline";
import { EVENT, KIND_LABEL, eventNote } from "@/components/bookings/booking-labels";

const ROLE_WORD: Record<Role, string> = { traveler: "Traveler", organizer: "Organizer", admin: "Admin" };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * What an admin may read before resolving a booking dispute: the payments, the booking's
 * history and the direct thread between traveler and organizer. Read-only, collapsed by
 * default so the card stays short; the booking's group chat is never shown.
 */
export function EvidenceBlock({
  evidence,
  organizer,
  headingLevel = 4,
}: {
  evidence: DisputeEvidence;
  /** The organizer's brand, for "by" lines in the history. */
  organizer?: string;
  /** Heading level of the three parts, so the outline stays in order wherever the block sits. */
  headingLevel?: 3 | 4;
}) {
  const [zoom, setZoom] = useState<Payment | null>(null);
  const { payments, timeline, messages } = evidence;
  const H = `h${headingLevel}` as "h3" | "h4";

  return (
    <>
    <details className="group mt-4 rounded-md border border-line bg-paper">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-3 py-2 font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" size={18} className="flex-none text-ink-3 transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none" />
        <span className="min-w-0">
          Evidence
          <span className="font-normal text-ink-2">
            : {plural(payments.length, "payment", "payments")}, {plural(messages.length, "message", "messages")}
          </span>
        </span>
      </summary>

      <div className="space-y-5 border-t border-line px-3 pb-4 pt-3 sm:px-4">
        <p className="text-sm text-ink-3">Read only. The booking&apos;s group chat is not shown.</p>

        <section>
          <H className="text-base font-semibold">Payments</H>
          {payments.length === 0 ? (
            <p className="mt-1 text-sm text-ink-3">No payments on this booking.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {payments.map((p) => (
                <PaymentRow key={p.id} p={p} onZoom={() => setZoom(p)} />
              ))}
            </ul>
          )}
        </section>

        <section>
          <H className="mb-3 text-base font-semibold">Booking history</H>
          <Timeline label="Booking history, oldest first" items={historyItems(timeline, organizer)} />
        </section>

        <section>
          <H className="text-base font-semibold">Messages</H>
          {messages.length === 0 ? (
            <p className="mt-1 text-sm text-ink-3">They have not exchanged messages about this trip.</p>
          ) : (
            <ol aria-label="Messages, oldest first" className="mt-2 divide-y divide-line rounded-md border border-line bg-card">
              {messages.map(({ message: m, author }) => (
                <li key={m.id} className="px-3 py-2.5">
                  <p className="text-sm text-ink-3">
                    <span className="font-semibold text-ink [overflow-wrap:anywhere]">{author.name}</span> · {ROLE_WORD[author.role]} ·{" "}
                    <time dateTime={m.createdAt} className="font-mono tabular">
                      {formatDateTime(m.createdAt)}
                    </time>
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-[0.9375rem] text-ink [overflow-wrap:anywhere]">{m.text}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </details>

    {/* Outside <details>: a closed disclosure hides its content, and the dialog must not depend on it. */}
    <Sheet open={zoom !== null} onClose={() => setZoom(null)} title="Receipt" description={zoom ? `${KIND_LABEL[zoom.kind]} · ${zoom.receiptName}` : undefined}>
      {zoom?.receiptData ? (
        <ReceiptFile data={zoom.receiptData} name={zoom.receiptName} alt={`Receipt ${zoom.receiptName}`} />
      ) : null}
    </Sheet>
    </>
  );
}

function PaymentRow({ p, onZoom }: { p: Payment; onZoom: () => void }) {
  return (
    <li className="flex gap-3 rounded-md border border-line bg-card px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="font-semibold">
            {KIND_LABEL[p.kind]} <Money amount={p.amount} className="font-semibold" />
          </span>
          <StatusChip kind="receipt" status={p.status} />
        </div>
        <p className="mt-1 text-sm text-ink-2">
          {METHOD[p.method]} · uploaded{" "}
          <time dateTime={p.submittedAt} className="font-mono tabular">
            {formatDateTime(p.submittedAt)}
          </time>
          {p.decidedAt ? (
            <>
              {" "}
              · checked{" "}
              <time dateTime={p.decidedAt} className="font-mono tabular">
                {formatDateTime(p.decidedAt)}
              </time>
            </>
          ) : null}
        </p>
        {p.status === "rejected" && p.rejectReason ? (
          <p className="mt-1 text-sm text-danger [overflow-wrap:anywhere]">Rejected: {p.rejectReason}</p>
        ) : null}
        {p.receiptData ? null : (
          <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-2">
            <Icon name="file" size={16} className="mt-0.5 flex-none text-ink-3" />
            <span className="min-w-0 font-mono [overflow-wrap:anywhere]">{p.receiptName}</span>
          </p>
        )}
      </div>
      {p.receiptData ? (
        <button
          type="button"
          onClick={onZoom}
          aria-haspopup="dialog"
          className="size-14 flex-none self-start overflow-hidden rounded-sm border border-line-2 bg-paper-2 p-0"
        >
          {isPicture(p.receiptData) ? (
            // eslint-disable-next-line @next/next/no-img-element -- a stored data URL preview
            <img src={p.receiptData} alt="" width={56} height={56} className="size-full object-cover" />
          ) : (
            <Icon name="file" size={24} className="mx-auto text-ink-2" />
          )}
          <span className="sr-only">View receipt {p.receiptName} full size</span>
        </button>
      ) : null}
    </li>
  );
}

function actorWord(actor: TimelineEvent["actor"], organizer?: string): ReactNode {
  if (actor === "traveler") return "Traveler";
  if (actor === "organizer") return organizer ?? "Organizer";
  if (actor === "admin") return "Lakbay admin";
  return "Lakbay";
}

export function historyItems(timeline: TimelineEvent[], organizer?: string): TimelineItem[] {
  return timeline.map((e, i) => {
    const meta = EVENT[e.kind];
    return { id: `${e.kind}-${i}`, title: meta.title, at: e.at, by: actorWord(e.actor, organizer), note: eventNote(e), tone: meta.tone, icon: meta.icon };
  });
}
