import Link from "next/link";
import type { TripView } from "@/lib/db/repo";
import { formatDate, formatDateRange } from "@/lib/format";
import { Money } from "@/components/ui/surface";
import { cx } from "@/components/ui/cx";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { CompareToggle } from "@/components/compare/compare-picker";
import { SaveToggle } from "./save-trip";
import { DownPaymentLine, MinimumChip, RatingLine, SlotsChip, splitDestination } from "./trip-meta";

/**
 * The trip as a printed ticket: destination stub on top, perforation, then the
 * facts a joiner compares. No photos: the place name is the picture.
 */
export function TripCard({
  trip,
  headingLevel = "h2",
  compareToggle = true,
  feature = false,
  slots = "chip",
}: {
  trip: TripView;
  headingLevel?: "h2" | "h3";
  /** Off for illustrative cards that are not real trips (styleguide worst case). */
  compareToggle?: boolean;
  /** Home's featured ticket: the stub grows to fill the card and the place name is set large. */
  feature?: boolean;
  /** "stamp": the rubber-stamp slots-left mark (home), instead of the status chip. */
  slots?: "chip" | "stamp";
}) {
  const { c } = trip;
  const { place, region } = splitDestination(c.destination);
  const H = headingLevel;
  return (
    <article className="ticket card-click flex min-w-0 flex-col" data-full={trip.isFull}>
      <div
        className={cx(
          "ticket-stub flex items-start justify-between gap-3 px-4 pb-4 pt-3.5",
          feature && "min-h-36 flex-1 sm:px-6 sm:pt-6 sm:pb-7",
        )}
      >
        <div className={cx("min-w-0", feature && "self-end")}>
          <p
            className={cx(
              "font-display font-bold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]",
              feature ? "text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl" : "text-2xl",
            )}
          >
            {place}
          </p>
          {region ? <p className="mt-1 text-sm font-medium opacity-85">{region}</p> : null}
        </div>
        <p className="flex-none text-right font-mono text-sm leading-tight tabular">
          <span className="block font-semibold uppercase">{formatDate(c.startDate, { month: "short", day: "numeric" })}</span>
          <span className="block">
            {trip.days} {trip.days === 1 ? "day" : "days"}
          </span>
        </p>
      </div>
      <div className="perforation" aria-hidden="true" />
      {/* Compact by default (about two tickets per phone screen): the stub already gives the start
          date and length, so the full date range and the per-day line stay on the featured ticket
          and the trip page. */}
      <div className={cx("flex flex-col px-4 pb-3 pt-3", feature ? "gap-2 pb-4 pt-4 sm:px-6" : "flex-1 gap-1.5")}>
        <H className={cx("font-semibold leading-snug", feature ? "text-xl" : "text-base")}>
          <Link href={`/trips/${trip.pkg.id}`} className="card-link no-underline">
            {c.name}
          </Link>
        </H>
        {feature ? (
          <p className="text-sm text-ink-2">
            <span className="font-mono tabular">{formatDateRange(c.startDate, c.endDate)}</span>
          </p>
        ) : null}
        <p className="flex gap-1.5 text-sm text-ink-2">
          <Icon name="pin" size={16} className="mt-0.5 flex-none text-ink-3" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="sr-only">Meeting point: </span>
            {c.meetingPoint}
          </span>
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
          <Link href={`/organizers/${trip.pkg.organizerId}`} className="font-medium text-ink-2 underline-offset-2">
            {trip.organizer.brand}
          </Link>
          <span aria-hidden="true" className="text-line-3">
            ·
          </span>
          <RatingLine rating={trip.rating} reviewCount={trip.reviewCount} />
        </p>
        <div
          className={cx(
            "mt-auto flex flex-wrap justify-between gap-x-3 gap-y-2 border-t border-line",
            feature ? "items-end pt-3" : "items-center pt-2.5",
          )}
        >
          <div className="min-w-0">
            <p className="leading-tight">
              <Money amount={c.pricePerSeat} className="text-xl font-semibold" />{" "}
              <span className="text-sm text-ink-2">per joiner</span>
            </p>
            {feature ? (
              <p className="mt-0.5 text-sm text-ink-3">
                <Money amount={trip.pricePerDay} /> a day · <DownPaymentLine c={c} />
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {slots === "stamp" ? <SlotsStamp trip={trip} /> : <SlotsChip trip={trip} />}
            <MinimumChip trip={trip} />
          </div>
        </div>
        {compareToggle ? (
          <div className="-mx-1.5 -mb-1.5 flex flex-wrap items-center justify-between gap-1">
            <CompareToggle id={trip.pkg.id} name={splitDestination(c.destination).place} />
            <SaveToggle id={trip.pkg.id} name={splitDestination(c.destination).place} />
          </div>
        ) : null}
      </div>
    </article>
  );
}

/** Slots left as a rubber stamp (.stamp): words first, warn ink when three or fewer are left. */
function SlotsStamp({ trip }: { trip: TripView }) {
  if (trip.isFull) return <span className="stamp">Full</span>;
  const few = trip.slotsLeft <= 3;
  return (
    <span className="stamp" data-tone={few ? "warn" : undefined}>
      {few ? "Only " : ""}
      {trip.slotsLeft} {trip.slotsLeft === 1 ? "slot" : "slots"} left
      <span className="sr-only"> of {trip.c.totalSlots}</span>
    </span>
  );
}

/** One line of text-shaped placeholder: the parent's font size and line height set its height. */
function Bar({ className }: { className?: string }) {
  return <span className={cx("skeleton inline-block align-middle", className)}>&nbsp;</span>;
}

/**
 * Same boxes, type sizes and line heights as TripCard (stub, two-line title, three
 * meta lines, money row, Compare row), so the real card replaces it without moving
 * anything below the list.
 */
export function TripCardSkeleton() {
  return (
    <div className="ticket flex min-w-0 flex-col" aria-hidden="true">
      <div className="ticket-stub flex items-start justify-between gap-3 px-4 pb-4 pt-3.5">
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-bold leading-[1.05]">
            <Bar className="w-2/3 bg-harbor-wash" />
          </p>
          <p className="mt-1 text-sm font-medium">
            <Bar className="w-1/3" />
          </p>
        </div>
        <p className="flex-none font-mono text-sm leading-tight">
          <span className="block">
            <Bar className="w-12" />
          </span>
          <span className="block">
            <Bar className="w-12" />
          </span>
        </p>
      </div>
      <div className="perforation" />
      <div className="flex flex-1 flex-col gap-1.5 px-4 pb-3 pt-3">
        <p className="text-base font-semibold leading-snug">
          <Bar className="w-11/12" />
          <br />
          <Bar className="w-1/2" />
        </p>
        <p className="text-sm">
          <Bar className="w-3/4" />
        </p>
        <p className="text-sm">
          <Bar className="w-2/3" />
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-2.5">
          <div className="min-w-0">
            <p className="text-xl leading-tight">
              <Bar className="w-28" />
            </p>
          </div>
          <span className="skeleton inline-flex">
            <Chip tone="neutral" icon="users" className="invisible">
              0 of 00 slots left
            </Chip>
          </span>
        </div>
        <div className="-mx-1.5 -mb-1.5">
          <span className="btn btn-sm invisible">Compare</span>
        </div>
      </div>
    </div>
  );
}
