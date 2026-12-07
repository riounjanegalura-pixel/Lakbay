import type { TripView } from "@/lib/db/repo";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Money } from "@/components/ui/surface";
import { cx } from "@/components/ui/cx";

/** "Moalboal and Badian, Cebu" → { place: "Moalboal and Badian", region: "Cebu" } */
export function splitDestination(destination: string): { place: string; region: string | null } {
  const i = destination.lastIndexOf(",");
  if (i === -1) return { place: destination.trim(), region: null };
  return { place: destination.slice(0, i).trim(), region: destination.slice(i + 1).trim() };
}

export function SlotsChip({ trip, className }: { trip: Pick<TripView, "isFull" | "slotsLeft" | "c">; className?: string }) {
  if (trip.isFull)
    return (
      <Chip tone="neutral" icon="ban" className={className}>
        Full
      </Chip>
    );
  const few = trip.slotsLeft <= 3;
  return (
    <Chip tone={few ? "warn" : "info"} icon={few ? "hourglass" : undefined} className={className}>
      {few ? "Only " : ""}
      {trip.slotsLeft} of {trip.c.totalSlots} slots left
    </Chip>
  );
}

type MinTrip = Pick<TripView, "minSlots" | "joined" | "minReached" | "needed">;

/** Lists: a small chip only while a minimum is set and not reached yet. */
export function MinimumChip({ trip, className }: { trip: MinTrip; className?: string }) {
  if (trip.minSlots === null || trip.minReached) return null;
  return (
    <Chip tone="warn" icon="users" className={className}>
      Needs {trip.needed} more to go
    </Chip>
  );
}

/** Trip detail: "Needs N to go. M joined." with a 6px bar for shape, or that the trip is going ahead. */
export function MinimumStatus({ trip, className }: { trip: MinTrip; className?: string }) {
  if (trip.minSlots === null) return null;
  if (trip.minReached)
    return (
      <p className={cx("flex items-start gap-2 text-sm font-medium text-ok", className)}>
        <Icon name="check" size={18} className="mt-px flex-none" />
        <span>Enough joiners: this trip is going ahead.</span>
      </p>
    );
  const pct = Math.min(100, Math.round((trip.joined / trip.minSlots) * 100));
  return (
    <div className={className}>
      <p className="flex items-start gap-2 text-sm">
        <Icon name="users" size={18} className="mt-px flex-none text-warn" />
        <span>
          <span className="font-semibold">
            Needs <span className="font-mono tabular">{trip.minSlots}</span> to go.
          </span>{" "}
          <span className="text-ink-2">
            <span className="font-mono tabular">{trip.joined}</span> joined.
          </span>
        </span>
      </p>
      <span aria-hidden="true" className="ml-[1.625rem] mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-harbor" style={{ width: `${pct}%` }} />
      </span>
      <p className="ml-[1.625rem] mt-1.5 text-sm text-ink-3">If too few join, the organizer moves the date or cancels with full refunds.</p>
    </div>
  );
}

export function RatingLine({
  rating,
  reviewCount,
  className,
}: {
  rating: number | null;
  reviewCount: number;
  className?: string;
}) {
  if (rating === null) return <span className={cx("text-ink-3", className)}>No reviews yet</span>;
  return (
    <span className={cx("inline-flex items-center gap-1", className)}>
      <Icon name="star" size={15} className="text-harbor" style={{ width: "1em", height: "1em" }} />
      <span className="font-mono tabular font-semibold">{rating.toFixed(1)}</span>
      <span className="text-ink-3">
        ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
      </span>
    </span>
  );
}

export function hasDownPayment(c: TripView["c"]): boolean {
  return c.downPaymentPerSeat > 0 && c.downPaymentPerSeat < c.pricePerSeat;
}

export function DownPaymentLine({ c, className }: { c: TripView["c"]; className?: string }) {
  return hasDownPayment(c) ? (
    <span className={className}>
      Down payment <Money amount={c.downPaymentPerSeat} />, balance later
    </span>
  ) : (
    <span className={className}>Pay in full</span>
  );
}
