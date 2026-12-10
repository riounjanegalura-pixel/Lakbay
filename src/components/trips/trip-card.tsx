import Link from "next/link";
import type { TripView } from "@/lib/db/repo";
import { formatDate, formatDateRange } from "@/lib/format";
import { Money } from "@/components/ui/surface";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { cx } from "@/components/ui/cx";
import { coverOf } from "@/lib/photos";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { CompareCorner } from "@/components/compare/compare-picker";
import { SaveToggle } from "./save-trip";
import { MinimumChip, RatingLine, SlotsChip, hasDownPayment, splitDestination } from "./trip-meta";

/** Inclusions listed on home's featured ticket (from 640px); the rest are on the trip page. */
const FEATURE_INCLUSIONS = 4;

/**
 * The trip as a printed ticket: destination stub on top, perforation, then the
 * facts a joiner compares. With a cover photo the stub becomes the photo, under a dark wash so the
 * place name stays readable; without one the place name is the picture.
 */
export function TripCard({
  trip,
  headingLevel = "h2",
  compareToggle = true,
  feature = false,
  slots = "chip",
  organizerLine = true,
}: {
  trip: TripView;
  headingLevel?: "h2" | "h3";
  /** Off for illustrative cards that are not real trips (styleguide worst case). */
  compareToggle?: boolean;
  /**
   * Home's featured ticket: the place name set large, the slots stamp in the stub, and price, down
   * payment and cost per day as three facts in a row. Stretched taller than its content, the stub
   * (the picture) takes all the extra height, so the details sit at the bottom.
   */
  feature?: boolean;
  /** "stamp": the rubber-stamp slots-left mark (home), instead of the status chip. */
  slots?: "chip" | "stamp";
  /** Off on the organizer's own page, whose header already says who and how well rated. */
  organizerLine?: boolean;
}) {
  const { c } = trip;
  const { place, region } = splitDestination(c.destination);
  const H = headingLevel;
  const cover = coverOf(c.photos);
  return (
    <article className="ticket card-click flex min-w-0 flex-col" data-full={trip.isFull}>
      {compareToggle ? <CompareCorner id={trip.pkg.id} name={place} /> : null}
      <div
        className={cx(
          "ticket-stub flex justify-between gap-3 px-4",
          cover && "ticket-stub-photo",
          // A narrow phone puts the date and stamp under the place instead of breaking the name.
          feature ? "flex-1 flex-wrap content-end items-end pb-5 pt-4 sm:px-6 sm:pt-6" : cover ? "items-end pb-3 pt-3.5" : "items-start pb-4 pt-3.5",
        )}
      >
        {cover ? (
          // Decorative: the place name beside it is the text. A data URL or link the organizer chose.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" width={600} height={400} loading="lazy" decoding="async" className="ticket-photo" />
        ) : null}
        <div className="min-w-0">
          <p
            className={cx(
              "font-display font-bold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere]",
              feature ? "text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl" : "text-2xl",
            )}
          >
            {place}
          </p>
          {feature ? (
            region || c.international ? <p className="mt-1 text-sm font-medium opacity-85">{[region, c.international ? "International" : ""].filter(Boolean).join(" · ")}</p> : null
          ) : (
            <p className="mt-1 font-mono text-sm tabular">
              <span className="font-semibold uppercase">{formatDate(c.startDate, { month: "short", day: "numeric" })}</span>
              {" · "}
              {trip.days} {trip.days === 1 ? "day" : "days"}
              {c.international ? " · Intl" : ""}
            </p>
          )}
        </div>
        {feature ? (
          <div className="ml-auto flex flex-none flex-col items-end gap-3">
            <p className="text-right font-mono text-sm leading-tight tabular">
              <span className="block font-semibold uppercase">{formatDate(c.startDate, { month: "short", day: "numeric" })}</span>
              <span className="block">
                {trip.days} {trip.days === 1 ? "day" : "days"}
              </span>
            </p>
            {slots === "stamp" ? <SlotsStamp trip={trip} /> : null}
          </div>
        ) : null}
      </div>
      <div className="perforation" aria-hidden="true" />
      {/* Compact by default (about two tickets per phone screen): the stub already gives the start
          date and length, so the full date range and the per-day line stay on the featured ticket
          and the trip page. */}
      <div className={cx("flex flex-col px-4 pb-3 pt-3", feature ? "gap-2 pb-4 pt-4 sm:px-6" : "flex-1 gap-1.5")}>
        <H className={cx("font-semibold leading-snug", feature ? "text-xl" : "text-lg")}>
          <Link href={`/trips/${trip.pkg.id}`} className="card-link no-underline">
            {c.name}
          </Link>
        </H>
        {feature ? (
          <p className="text-sm text-ink-2">
            <span className="tabular">{formatDateRange(c.startDate, c.endDate)}</span>
          </p>
        ) : null}
        <p className="truncate text-sm text-ink-2" title={c.meetingPoint}>
          <span className="sr-only">Meeting point: </span>
          {c.meetingPoint}
        </p>
        {organizerLine ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
            <Link href={`/organizers/${trip.pkg.organizerId}`} className="font-medium text-ink-2 underline-offset-2 pointer-coarse:-my-3 pointer-coarse:py-3">
              {trip.organizer.brand}
            </Link>
            {trip.organizer.verification === "verified" ? <VerifiedBadge className="-ml-1 size-4" /> : null}
            <span aria-hidden="true" className="text-line-3">
              ·
            </span>
            <RatingLine rating={trip.rating} reviewCount={trip.reviewCount} />
          </p>
        ) : null}
        {feature ? (
          <>
            {c.inclusions.length > 0 ? (
              <div className="mt-2 hidden sm:block">
                <p className="text-sm font-semibold text-ink-2">Included</p>
                <ul className="mt-1 grid gap-x-6 gap-y-1 text-sm text-ink-2 sm:grid-cols-2">
                  {c.inclusions.slice(0, FEATURE_INCLUSIONS).map((x) => (
                    <li key={x} className="flex min-w-0 items-start gap-1.5">
                      <Icon name="check" size={16} className="mt-0.5 flex-none text-ok" />
                      <span className="min-w-0">{x}</span>
                    </li>
                  ))}
                </ul>
                {c.inclusions.length > FEATURE_INCLUSIONS ? (
                  <p className="mt-1 text-sm text-ink-3">and {c.inclusions.length - FEATURE_INCLUSIONS} more on the trip page</p>
                ) : null}
              </div>
            ) : null}
            <dl className="mt-2 grid grid-cols-3 gap-3 border-y border-line py-3">
              <div className="flex min-w-0 flex-col justify-between">
                <dt className="text-sm text-ink-3">Per joiner</dt>
                <dd>
                  <Money amount={c.pricePerSeat} className="text-xl font-semibold sm:text-2xl" />
                </dd>
              </div>
              <div className="flex min-w-0 flex-col justify-between">
                <dt className="text-sm text-ink-3">Down payment</dt>
                <dd>
                  {hasDownPayment(c) ? (
                    <Money amount={c.downPaymentPerSeat} className="text-xl font-semibold sm:text-2xl" />
                  ) : (
                    <span className="text-base font-semibold">Pay in full</span>
                  )}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col justify-between">
                <dt className="text-sm text-ink-3">A day</dt>
                <dd>
                  <Money amount={trip.pricePerDay} className="text-xl font-semibold sm:text-2xl" />
                </dd>
              </div>
            </dl>
            {slots !== "stamp" || (trip.minSlots !== null && !trip.minReached) ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {slots === "stamp" ? null : <SlotsChip trip={trip} />}
                <MinimumChip trip={trip} />
              </div>
            ) : null}
          </>
        ) : (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-2.5">
            <div className="min-w-0">
              <p className="leading-tight">
                <Money amount={c.pricePerSeat} className="text-lg font-semibold" />{" "}
                <span className="text-sm text-ink-2">per joiner</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {slots === "stamp" ? <SlotsStamp trip={trip} /> : <SlotsChip trip={trip} />}
              <MinimumChip trip={trip} />
            </div>
          </div>
        )}
        {compareToggle ? (
          <div className="-mx-1.5 -mb-1.5 flex justify-end">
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
      <div className="ticket-stub flex min-h-40 items-start justify-between gap-3 px-4 pb-4 pt-3.5">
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
