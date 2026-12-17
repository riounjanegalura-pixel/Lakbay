"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  pendingListings,
  repo,
  rescheduledListings,
  type FieldChange,
  type ListingRow,
  type PackageContent,
  type Reschedule,
  type RescheduledRow,
} from "@/lib/db/repo";
import { formatDate, formatDateRange, formatDateTime, formatPeso, formatRefundWindow, tripDays, formatTime } from "@/lib/format";
import { CountHeading } from "@/components/ui/count-heading";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Money, Notice } from "@/components/ui/surface";
import { DayByDay } from "@/components/trips/trip-detail";
import { BlockedButton, Facts, PageHead, ReasonDialog, VERIFICATION, VerificationChip, errorText, useFlash } from "@/components/organizer/kit";
import { DataTable } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-dialog";
import { Pager } from "@/components/ui/pager";
import { usePaged } from "@/lib/list";
import { AdminScreen, type AdminCtx } from "./admin-screen";

/**
 * Listing review. One card per listing, oldest first, never side by side:
 * the admin has to read the whole thing before approving, so every field is
 * shown (nothing hidden behind a disclosure). A new package shows the full
 * read-only summary; an edit shows only what changes, before over after,
 * with words ("Now", "After approval") so it never relies on colour or
 * strike-through. The first card the admin can act on is "Next up" with the
 * screen's one orange Approve; the rest are outlined; Send back is quiet.
 */
export function AdminListings() {
  return <AdminScreen title="Listings">{(ctx) => <Listings ctx={ctx} />}</AdminScreen>;
}

const canApprove = (r: ListingRow) => r.kind === "edit" || r.organizer.verification === "verified";

/** Every published trip that has not ended, with the one thing the admin can do to it: take it down. */
function Published({ ctx }: { ctx: AdminCtx }) {
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const flash = useFlash();
  const router = useRouter();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(ctx.now);
  const trips = ctx.db.packages
    .filter((p) => p.status === "published" && p.content.endDate >= today)
    .sort((a, b) => a.content.startDate.localeCompare(b.content.startDate));
  const brandOf = (organizerId: string) => ctx.db.organizers.find((o) => o.userId === organizerId)?.brand ?? "Unknown organizer";
  const liveOn = (packageId: string) =>
    ctx.db.bookings.filter((b) => b.packageId === packageId && ["awaiting_payment", "confirmed"].includes(b.status)).length;
  const hit = removing ? liveOn(removing.id) : 0;
  return (
    <section aria-labelledby="pub-h" className="mt-10">
      <CountHeading id="pub-h" count={trips.length} className="mb-3">
        Published trips
      </CountHeading>
      {flash.node}
      {trips.length === 0 ? (
        <p className="text-ink-3">No published trips.</p>
      ) : (
        <DataTable
          label="Published trips"
          noun="trips"
          rows={trips}
          rowId={(p) => p.id}
          now={ctx.now}
          columns={[
            { id: "trip", header: "Trip", cell: (p) => p.content.name, sort: true },
            { id: "organizer", header: "Organizer", cell: (p) => brandOf(p.organizerId), sort: true, filter: true },
            { id: "dates", header: "Dates", cell: (p) => formatDateRange(p.content.startDate, p.content.endDate), sort: true },
          ]}
          spec={{
            searchText: (p) => `${p.content.name} ${brandOf(p.organizerId)}`,
            filterValue: { organizer: (p) => brandOf(p.organizerId) },
            sortValue: { trip: (p) => p.content.name, organizer: (p) => brandOf(p.organizerId), dates: (p) => p.content.startDate },
          }}
          actions={[
            { id: "open", icon: "eye", label: (p) => `Open ${p.content.name}` },
            { id: "remove", icon: "ban", label: (p) => `Remove ${p.content.name}` },
          ]}
          onOpen={(p, action) => (action === "remove" ? setRemoving({ id: p.id, name: p.content.name }) : router.push(`/trips/${p.id}`))}
          empty={null}
        />
      )}
      <ReasonDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove this trip"
        description={removing?.name}
        label="Reason"
        hint="Required. The organizer and every joiner receive it."
        missingMessage="Write the reason."
        confirmLabel="Remove trip"
        confirmIcon="ban"
        onConfirm={(reason) => {
          if (!removing) return;
          repo.removeTrip({ adminId: ctx.user.id, packageId: removing.id, reason });
          flash.show(<>Removed {removing.name}. Its bookings are cancelled with full refunds.</>);
          setRemoving(null);
        }}
      >
        {removing ? (
          <p>
            {hit === 0 ? "Nobody has a live booking on it. " : `${hit} live ${hit === 1 ? "booking is" : "bookings are"} cancelled and everything paid is refunded. `}This
            can&apos;t be undone.
          </p>
        ) : null}
      </ReasonDialog>
    </section>
  );
}

function Listings({ ctx }: { ctx: AdminCtx }) {
  const rows = pendingListings(ctx.db);
  const flash = useFlash();
  const [sendBack, setSendBack] = useState<ListingRow | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);

  const approve = (r: ListingRow) => {
    setError(null);
    try {
      repo.approvePackage({ adminId: ctx.user.id, packageId: r.pkg.id });
      flash.show(
        r.kind === "new" ? (
          <>Approved {r.pkg.content.name}. It is public now and travelers can book it.</>
        ) : (
          <>Approved the edit to {r.pkg.content.name}. The new details are public; existing bookings keep what they booked.</>
        ),
      );
    } catch (e) {
      setError({ id: r.pkg.id, text: errorText(e) });
    }
  };

  return (
    <>
      <PageHead title="Listings">
        New packages, and edits to price, dates, inclusions or refund policy, wait here for your approval before travelers see them.
      </PageHead>
      {flash.node}

      <RecordTable
        label="Listings to review"
        noun="listings"
        rows={rows}
        rowId={(r) => r.pkg.id}
        now={ctx.now}
        columns={[
          { id: "trip", header: "Trip", cell: (r) => r.pkg.content.name, sort: true },
          { id: "organizer", header: "Organizer", cell: (r) => r.organizer.brand, sort: true, filter: true },
          { id: "kind", header: "Kind", cell: (r) => (r.kind === "new" ? "New package" : "Edit"), filter: true },
          { id: "dates", header: "Dates", cell: (r) => formatDateRange(r.pkg.content.startDate, r.pkg.content.endDate) },
        ]}
        spec={{
          searchText: (r) => `${r.pkg.content.name} ${r.organizer.brand}`,
          filterValue: { organizer: (r) => r.organizer.brand, kind: (r) => (r.kind === "new" ? "New package" : "Edit") },
          sortValue: { trip: (r) => r.pkg.content.name, organizer: (r) => r.organizer.brand },
        }}
        needsAttention={() => true}
        actions={[{ id: "review", icon: "eye", label: (r) => `Review ${r.pkg.content.name}` }]}
        empty={
          <EmptyState
            icon="list"
            title="No listings waiting"
            action={
              <ButtonLink href="/trips" variant="secondary">
                See published trips
              </ButtonLink>
            }
          >
            <p>When an organizer submits a new package or an edit that needs approval, it shows up here.</p>
          </EmptyState>
        }
        titleOf={(r) => r.pkg.content.name}
        render={(r) => (
          <ol>
            <ListingCard
              key={r.pkg.id}
              row={r}
              next
              error={error?.id === r.pkg.id ? error.text : null}
              onApprove={() => approve(r)}
              onSendBack={() => setSendBack(r)}
            />
          </ol>
        )}
      />

      <Rescheduled rows={rescheduledListings(ctx.db)} />
      <Published ctx={ctx} />

      <ReasonDialog
        open={sendBack !== null}
        onClose={() => setSendBack(null)}
        title={sendBack?.kind === "edit" ? "Send back this edit" : "Send back this package"}
        description={sendBack ? `${sendBack.pkg.content.name} · ${sendBack.organizer.brand}` : undefined}
        label="What should they change?"
        hint="Required. The organizer sees it on the package and gets a notification."
        missingMessage="Tell the organizer what to change."
        confirmLabel="Send back"
        confirmIcon="rotate"
        onConfirm={(note) => {
          if (!sendBack) return;
          const r = sendBack;
          repo.rejectPackage({ adminId: ctx.user.id, packageId: r.pkg.id, note });
          setSendBack(null);
          flash.show(
            r.kind === "edit" ? (
              <>Sent the edit to {r.pkg.content.name} back. The approved version stays public, unchanged.</>
            ) : (
              <>Sent {r.pkg.content.name} back to {r.organizer.brand}. It stays private until they submit it again.</>
            ),
          );
        }}
      >
        {sendBack?.kind === "edit" ? (
          <p>The waiting edit is dropped. The approved version stays public, exactly as it is now, and the organizer can submit a new edit.</p>
        ) : (
          <p>The package stays private. The organizer sees your note and can fix it and submit it again.</p>
        )}
      </ReasonDialog>
    </>
  );
}

function ListingCard({
  row,
  next,
  error,
  onApprove,
  onSendBack,
}: {
  row: ListingRow;
  next: boolean;
  error: string | null;
  onApprove: () => void;
  onSendBack: () => void;
}) {
  const { pkg, organizer, organizerUser, kind } = row;
  const shown = kind === "edit" && pkg.pendingEdit ? pkg.pendingEdit : pkg.content;
  const id = `ls-${pkg.id}`;
  const approvable = canApprove(row);
  const v = VERIFICATION[organizer.verification];
  return (
    <li aria-labelledby={id} className={cx("rounded-lg border bg-card shadow-paper", next ? "border-sun/40 shadow-lift" : "border-line")}>
      <div className="p-4 sm:p-5">
        {next ? <p className="mb-2 font-mono text-xs font-semibold uppercase tracking-wider text-sun-ink">Next up</p> : null}
        {kind === "new" ? (
          <Chip tone="info" icon="package">
            New package
          </Chip>
        ) : (
          <Chip tone="warn" icon="clock">
            Edit to a live trip
          </Chip>
        )}
        <h2 id={id} className="mt-2 text-xl font-bold leading-snug [overflow-wrap:anywhere]">
          {shown.name}
        </h2>
        <p className="mt-0.5 text-ink-2">
          <span className="tabular">{formatDateRange(shown.startDate, shown.endDate)}</span> · {shown.destination}
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.9375rem]">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            By <span className="font-semibold">{organizer.brand}</span>
            <span className="text-ink-2"> · {organizerUser.name}</span>
          </span>
          <VerificationChip status={organizer.verification} />
        </p>
      </div>

      <div className="border-t border-line p-4 sm:p-5">{kind === "new" ? <FullSummary c={pkg.content} /> : <Changes row={row} />}</div>

      <div className="border-t border-line p-4 sm:p-5">
        {error ? (
          <div role="alert" className="mb-4">
            <Notice tone="danger" icon="alert" title="Not approved">
              {error}
            </Notice>
          </div>
        ) : null}
        <div className="flex flex-wrap items-start gap-2">
          {approvable ? (
            <Button variant="primary" className="flex-1 sm:flex-none" onClick={onApprove} aria-describedby={`${id}-help`}>
              <Icon name="check" size={18} />
              {kind === "new" ? "Approve and publish" : "Approve edit"}
              <span className="sr-only"> for {shown.name}</span>
            </Button>
          ) : (
            <BlockedButton
              variant="secondary"
              className="flex-1 sm:flex-none"
              reason={
                <>
                  {organizer.brand} is not verified yet{organizer.verification === "unverified" ? "" : ` (${v.label.toLowerCase()})`}.{" "}
                  <Link href="/admin/organizers" className="font-semibold text-harbor-ink underline">
                    Verify the organizer first
                  </Link>
                  .
                </>
              }
            >
              <Icon name="check" size={18} />
              Approve and publish
            </BlockedButton>
          )}
          <Button variant="quiet" className="flex-1 sm:flex-none" onClick={onSendBack} aria-haspopup="dialog">
            Send back<span className="sr-only"> {shown.name}</span>
          </Button>
        </div>
        {approvable ? (
          <p id={`${id}-help`} className="mt-2 text-sm text-ink-3">
            {kind === "new"
              ? "Approving publishes it: travelers can find it and book it right away."
              : "Approving makes these changes public for new bookings. Existing bookings keep what they booked."}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/* ── Rescheduled departures: read-only record ──────────────────────────── */

/**
 * Organizers move a published departure without admin approval (travelers
 * answer it themselves), so this is information, not a queue: no buttons,
 * no orange. One card per trip (latest move first), each move a row inside
 * it: when, "Was" then "Moved to" in mono, and the organizer's reason.
 */
function Rescheduled({ rows }: { rows: RescheduledRow[] }) {
  const paged = usePaged(rows, 6);
  if (rows.length === 0) return null;
  return (
    <section id="rescheduled" aria-labelledby="rs-h" className="mt-10 scroll-mt-6">
      <h2 id="rs-h" className="text-xl font-bold">
        Rescheduled departures
      </h2>
      <p className="mt-1 mb-4 max-w-[65ch] text-ink-2">
        Organizers moved these trips themselves. At each move, travelers with a booking were asked to accept the new dates or cancel (refunded only if their
        booking&apos;s terms allowed it). A trip the organizer cancelled later is marked Cancelled. Nothing here needs your approval.
      </p>
      <ul className="space-y-4">
        {paged.shown.map((r) => (
          <RescheduledCard key={r.packageId} row={r} />
        ))}
      </ul>
      <Pager page={paged.page} pages={paged.pages} total={paged.total} pageSize={6} noun="rescheduled departures" onPage={paged.setPage} />
    </section>
  );
}

function RescheduledCard({ row }: { row: RescheduledRow }) {
  const id = `rs-${row.packageId}`;
  const n = row.moves.length;
  const cancelled = row.status === "cancelled";
  // /trips/[id] renders published and cancelled packages only; any other status has no public page.
  const hasPage = row.status === "published" || cancelled;
  return (
    <li aria-labelledby={id} className="rounded-lg border border-line bg-card shadow-paper">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 p-4 sm:p-5">
        <div className="min-w-0">
          {cancelled ? (
            <Chip tone="danger" icon="ban" className="mb-2">
              Cancelled after the move
            </Chip>
          ) : null}
          <h3 id={id} className="text-lg font-bold leading-snug [overflow-wrap:anywhere]">
            {row.name}
          </h3>
          <p className="mt-0.5 text-[0.9375rem] text-ink-2 [overflow-wrap:anywhere]">
            By <span className="font-semibold text-ink">{row.brand}</span> · moved <span className="font-mono tabular">{n}</span>{" "}
            {n === 1 ? "time" : "times"}
          </p>
        </div>
        {hasPage ? (
          <Link href={`/trips/${row.packageId}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-harbor">
            {cancelled ? "See the trip page" : "See the live trip"}
            <span className="sr-only">: {row.name}</span>
            <Icon name="arrow-right" size={16} />
          </Link>
        ) : null}
      </div>
      <ol aria-label={`Moves for ${row.name}, newest first`} className="divide-y divide-line border-t border-line">
        {row.moves.map((m, i) => (
          <MoveRow key={`${m.at}-${i}`} m={m} latest={i === 0 && n > 1} />
        ))}
      </ol>
    </li>
  );
}

function MoveRow({ m, latest }: { m: Reschedule; latest: boolean }) {
  return (
    <li className="p-4 sm:px-5">
      <p className="text-sm text-ink-3">
        Moved <time dateTime={m.at} className="tabular">{formatDateTime(m.at)}</time>
        {latest ? <span className="font-semibold text-ink-2"> · latest</span> : null}
      </p>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2 sm:gap-x-4">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-3">Was</dt>
          <dd className="mt-0.5 font-mono text-ink-2 tabular">{formatDateRange(m.oldStart, m.oldEnd)}</dd>
        </div>
        <div className="border-t border-dashed border-line-2 pt-3 sm:border-0 sm:pt-0">
          <dt className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-harbor-ink">
            <Icon name="arrow-right" size={14} />
            Moved to
          </dt>
          <dd className="mt-0.5 font-mono font-semibold text-ink tabular">{formatDateRange(m.newStart, m.newEnd)}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-3">Reason</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{m.reason || "—"}</dd>
        </div>
      </dl>
    </li>
  );
}

/* ── A new package: every field, read-only ─────────────────────────────── */

function FullSummary({ c }: { c: PackageContent }) {
  const days = tripDays(c.startDate, c.endDate);
  const hasDown = c.downPaymentPerSeat > 0 && c.downPaymentPerSeat < c.pricePerSeat;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="space-y-6">
        <Section title="Trip facts">
          <Facts
            items={[
              ["Dates", <span key="d" className="font-mono font-medium tabular">{formatDateRange(c.startDate, c.endDate)}</span>],
              ["Length", `${days} ${days === 1 ? "day" : "days"}`],
              ["Trip type", c.international ? "International" : "Domestic"],
              ["Destination", c.destination],
              ["Meeting point", c.meetingPoint],
              ["Call time", c.callTime ? formatTime(c.callTime) : "Not set"],
              ["Things to bring", c.thingsToBring?.length ? c.thingsToBring.join(", ") : "None listed"],
              ["Estimated extras", c.extraCostPerSeat ? <Money key="x" amount={c.extraCostPerSeat} /> : "Not set"],
              ["Price per joiner", <Money key="p" amount={c.pricePerSeat} />],
              ["Child price (3 to 11)", c.childPricePerSeat !== undefined ? <Money key="cp" amount={c.childPricePerSeat} /> : "Adult price"],
              ["Infant price (under 3)", c.infantPricePerSeat !== undefined ? <Money key="ip" amount={c.infantPricePerSeat} /> : "Adult price"],
              ["Total slots", <span key="s" className="font-mono tabular">{c.totalSlots}</span>],
              ["Minimum joiners", c.minSlots ? <span key="m" className="font-mono tabular">{c.minSlots}</span> : "No minimum"],
              ["Down payment", hasDown ? <Money key="dp" amount={c.downPaymentPerSeat} /> : "None, pay in full"],
              ["Balance due", c.balanceDueDate ? <span key="b" className="tabular">{formatDate(c.balanceDueDate)}</span> : "—"],
              ["Processing fee", <span key="f" className="font-mono tabular">{c.processingFeePercent ?? 10}%</span>],
            ]}
          />
        </Section>
        <Section title="Photos">
          <Photos photos={c.photos} />
        </Section>
        <div className="grid gap-6 sm:grid-cols-2">
          <Section title="Inclusions">
            <ItemList items={c.inclusions} empty="None listed" />
          </Section>
          <Section title="Exclusions">
            <ItemList items={c.exclusions} empty="None listed" />
          </Section>
        </div>
        <Section title="Refund policy">
          <p className="font-semibold text-ink">{c.refundable === false ? "Non-refundable once paid" : `Refundable ${formatRefundWindow(c.refundDaysBefore)}`}</p>
          <p className="whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{c.refundPolicy || "—"}</p>
        </Section>
      </div>
      <Section title={`Day by day · ${c.itinerary.length} ${c.itinerary.length === 1 ? "day" : "days"}`}>
        <DayByDay c={c} headingLevel="h4" />
      </Section>
    </div>
  );
}

/** The pictures themselves: approving a listing publishes them. */
function Photos({ photos }: { photos: string[] }) {
  if (photos.length === 0) return <p className="font-normal text-ink-3">None</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((src, i) => (
        <li key={i} className="h-24 w-36 overflow-hidden rounded-md border border-line bg-paper-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- stored photos are data URLs */}
          <img src={src} alt={`Trip photo ${i + 1}`} className="size-full object-cover" />
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">{title}</h3>
      {children}
    </section>
  );
}

function ItemList({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="text-ink-3">{empty}</p>;
  return (
    <ul className="space-y-1">
      {items.map((x, i) => (
        <li key={`${x}-${i}`} className="flex gap-2">
          <span aria-hidden="true" className="mt-2.5 size-1.5 flex-none rounded-full bg-ink-3" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{x}</span>
        </li>
      ))}
    </ul>
  );
}

/* ── An edit: what changes, before over after ──────────────────────────── */

export const FIELD_LABEL: Record<keyof PackageContent, string> = {
  name: "Trip name",
  destination: "Destination",
  international: "Trip type",
  startDate: "Start date",
  endDate: "End date",
  meetingPoint: "Meeting point",
  callTime: "Call time",
  thingsToBring: "Things to bring",
  extraCostPerSeat: "Estimated extra expenses",
  itinerary: "Day-by-day itinerary",
  inclusions: "Inclusions",
  travelDocs: "Visa or passport",
  exclusions: "Exclusions",
  pricePerSeat: "Price per joiner",
  childPricePerSeat: "Child price",
  infantPricePerSeat: "Infant price",
  totalSlots: "Total slots",
  minSlots: "Minimum joiners",
  downPaymentPerSeat: "Down payment per joiner",
  balanceDueDate: "Balance due",
  refundPolicy: "Refund policy",
  processingFeePercent: "Processing fee",
  refundable: "Refundable",
  refundDaysBefore: "Refund window",
  photos: "Photos",
  ticketFile: "Ticket file",
};

function Changes({ row }: { row: ListingRow }) {
  const { changes, activeBookings, pkg } = row;
  const money = changes.some((c) => c.field === "pricePerSeat" || c.field === "downPaymentPerSeat" || c.field === "childPricePerSeat" || c.field === "infantPricePerSeat");
  const dates = changes.some((c) => c.field === "startDate" || c.field === "endDate");
  return (
    <>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-3">
          What changes · <span className="font-mono tabular">{changes.length}</span> {changes.length === 1 ? "field" : "fields"}
        </h3>
        <Link href={`/trips/${pkg.id}`} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-harbor">
          See the live trip
          <Icon name="arrow-right" size={16} />
        </Link>
      </div>
      {money ? (
        <Notice tone="info" icon="wallet" title={priceKeepLine(activeBookings)} className="mb-4">
          Every booking keeps the price and down payment it was made at.
        </Notice>
      ) : null}
      {dates ? (
        <Notice tone="warn" icon="calendar" title={datesLine(activeBookings)} className="mb-4">
          On approval, each of them is asked to accept the new dates or cancel (cancelling gets back everything they paid).
        </Notice>
      ) : null}
      {changes.length === 0 ? (
        <p className="text-ink-3">No field differs from the live version.</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {changes.map((ch) => (
            <ChangeRow key={ch.field} ch={ch} />
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-ink-3">While you decide, travelers keep seeing the approved version.</p>
    </>
  );
}

function datesLine(n: number): string {
  if (n === 0) return "The dates change. No one has booked yet.";
  return n === 1 ? "The dates change for 1 existing booking." : `The dates change for ${n} existing bookings.`;
}

export function priceKeepLine(n: number): string {
  if (n === 0) return "No existing bookings are affected; only new bookings use the new price.";
  return n === 1
    ? "1 existing booking keeps its original price; only new bookings use the new price."
    : `${n} existing bookings keep their original price; only new bookings use the new price.`;
}

export function ChangeRow({ ch }: { ch: FieldChange }) {
  return (
    <li className="p-3.5 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
      <p className="font-semibold">{FIELD_LABEL[ch.field]}</p>
      <div className="mt-2 sm:mt-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Now (public)</p>
        <div className="mt-0.5 text-ink-2">
          <FieldValue field={ch.field} value={ch.before} />
        </div>
      </div>
      <div className="mt-3 border-t border-dashed border-line-2 pt-3 sm:mt-0 sm:border-0 sm:pt-0">
        <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-harbor-ink">
          <Icon name="arrow-right" size={14} />
          After approval
        </p>
        <div className="mt-0.5 font-semibold text-ink">
          <FieldValue field={ch.field} value={ch.after} />
        </div>
      </div>
    </li>
  );
}

function FieldValue({ field, value }: { field: keyof PackageContent; value: PackageContent[keyof PackageContent] }) {
  switch (field) {
    case "pricePerSeat":
    case "childPricePerSeat":
    case "infantPricePerSeat":
    case "downPaymentPerSeat":
      return <span className="font-mono tabular">{value === undefined ? "Not set" : formatPeso(value as number)}</span>;
    case "totalSlots":
      return <span className="font-mono tabular">{value as number}</span>;
    case "international":
      return <span>{value ? "International" : "Domestic"}</span>;
    case "refundable":
      return <span>{value === false ? "Non-refundable once paid" : "Refundable until a cut-off"}</span>;
    case "refundDaysBefore":
      return <span>{formatRefundWindow(value as number | null | undefined)}</span>;
    case "processingFeePercent":
      return <span className="font-mono tabular">{(value as number | undefined) ?? 10}%</span>;
    case "minSlots":
      return value ? <span className="font-mono tabular">{value as number}</span> : <span>No minimum</span>;
    case "startDate":
    case "endDate":
    case "balanceDueDate":
      return <span className="tabular">{value ? formatDate(value as string) : "—"}</span>;
    case "itinerary": {
      const days = value as PackageContent["itinerary"];
      return (
        <ol className="space-y-1">
          {days.map((d, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">
              <span className="font-mono text-sm tabular">Day {i + 1}:</span> {d.title}
              {d.details ? <span className="block text-sm font-normal text-ink-2">{d.details}</span> : null}
            </li>
          ))}
        </ol>
      );
    }
    case "callTime":
      return <span>{value ? formatTime(value as string) : "Not set"}</span>;
    case "extraCostPerSeat":
      return value === undefined ? <span>Not set</span> : <span className="font-mono tabular">{formatPeso(value as number)}</span>;
    case "thingsToBring":
      return <ItemList items={(value as string[] | undefined) ?? []} empty="None" />;
    case "inclusions":
    case "exclusions":
      return <ItemList items={value as string[]} empty="None" />;
    case "photos":
      return <Photos photos={value as string[]} />;
    case "ticketFile":
      return <span className="[overflow-wrap:anywhere]">{value ? (value as { name: string }).name : "None"}</span>;
    default:
      return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{(value as string) || "—"}</span>;
  }
}
