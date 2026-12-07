"use client";

import Link from "next/link";
import { tripView, useDb } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { splitDestination } from "@/components/trips/trip-meta";
import { useEffect } from "react";
import { MAX_COMPARE, compare, compareMode, useCompare, useCompareMode } from "./compare-store";

export function compareHref(ids: string[]) {
  return `/compare?ids=${ids.map(encodeURIComponent).join(",")}`;
}

/** The toolbar button that turns Compare mode on and off. Leaving the page turns it off. */
export function CompareModeButton({ className }: { className?: string }) {
  const on = useCompareMode();
  useEffect(() => () => compareMode.set(false), []);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => compareMode.set(!on)}
      className={cx("btn btn-sm gap-1.5", on ? "btn-secondary border-harbor bg-harbor-wash text-harbor-ink" : "btn-secondary", className)}
    >
      <Icon name="scale" size={18} />
      Compare
    </button>
  );
}

/**
 * The small checkbox at the top right of a trip card while Compare mode is on. Its tap area is
 * 44px; the rest of the card still opens the trip. At the limit a further tap is refused in the
 * tray, which says why.
 */
export function CompareCorner({ id, name }: { id: string; name: string }) {
  const mode = useCompareMode();
  const { ids } = useCompare();
  if (!mode) return null;
  const on = ids.includes(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => compare.toggle(id, name)}
      className="compare-corner"
    >
      <span aria-hidden="true" className="compare-corner-box">
        {on ? <Icon name="check" size={14} /> : null}
      </span>
      <span className="sr-only">Compare {name}</span>
    </button>
  );
}

/**
 * The persistent picker tray: sticky at the bottom of the browsing screens,
 * above the phone tab bar. Lists the picks, refuses a fourth out loud, and
 * offers Compare from two picks. It is the screen's orange action once ready.
 */
export function CompareTray({ className }: { className?: string }) {
  const db = useDb();
  const { ids, notice } = useCompare();
  const mode = useCompareMode();
  const picks = db
    ? ids
        .map((id) => tripView(db, id))
        .filter((t): t is NonNullable<typeof t> => t !== null && t.pkg.status === "published")
    : [];
  // One live region that stays mounted, so the first "added" is announced too.
  const live = (
    <p role="status" className="sr-only">
      {notice}
    </p>
  );
  if (!mode || picks.length === 0) return live;
  const ready = picks.length >= 2;
  const refused = notice.startsWith("You can compare up to");

  return (
    <>
    {live}
    <section
      aria-label="Trips to compare"
      className={cx(
        "sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] z-30 mt-6 md:bottom-4",
        className,
      )}
    >
      <div className="rounded-lg border border-harbor/30 bg-card px-3 py-2.5 shadow-lift sm:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex-none text-sm font-semibold text-ink-2">
            Compare <span className="font-mono tabular text-ink">{picks.length}</span>
            <span className="text-ink-3"> of {MAX_COMPARE}</span>
            {!ready ? <span className="block text-xs font-normal text-ink-3">Pick one more</span> : null}
          </p>
          <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5 max-sm:order-last max-sm:basis-full">
            {picks.map((t) => {
              const { place } = splitDestination(t.c.destination);
              return (
                <li key={t.pkg.id} className="flex min-w-0 max-w-full items-center rounded-sm border border-line-2 bg-paper">
                  <Link
                    href={`/trips/${t.pkg.id}`}
                    className="min-w-6 truncate py-[max(0.25rem,calc((var(--target-size)-1.25rem)/2))] pl-2 pr-1 text-sm font-medium no-underline hover:underline max-w-[9.5rem] sm:max-w-[14rem]"
                    title={t.c.name}
                  >
                    {place}
                  </Link>
                  <button
                    type="button"
                    onClick={() => compare.remove(t.pkg.id)}
                    className="grid min-h-[max(var(--target-size),2rem)] min-w-[max(var(--target-size),2rem)] place-items-center rounded-sm text-ink-3 hover:text-ink"
                    aria-label={`Remove ${place} from compare`}
                  >
                    <Icon name="x" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="ml-auto flex flex-none items-center gap-2">
            {ready ? (
              <ButtonLink href={compareHref(picks.map((t) => t.pkg.id))} variant="primary" size="sm">
                <Icon name="scale" size={18} />
                Compare {picks.length} trips
              </ButtonLink>
            ) : (
              <button type="button" disabled className="btn btn-secondary btn-sm">
                <Icon name="scale" size={18} />
                Compare
              </button>
            )}
          </div>
        </div>
        {refused ? (
          <p aria-hidden="true" className="mt-2 text-sm font-semibold text-danger">
            <Icon name="alert" size={16} className="mr-1.5 inline align-[-3px]" />
            {notice}
          </p>
        ) : null}
      </div>
    </section>
    </>
  );
}
