"use client";

import Link from "next/link";
import { tripView, useDb } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { splitDestination } from "@/components/trips/trip-meta";
import { MAX_COMPARE, compare, useCompare } from "./compare-store";

export function compareHref(ids: string[]) {
  return `/compare?ids=${ids.map(encodeURIComponent).join(",")}`;
}

/**
 * A toggle on each trip: pressed = in the comparison. Never disabled at the
 * limit: a fourth press is refused with a reason in the tray, which a disabled
 * control could not give.
 */
export function CompareToggle({ id, name, className }: { id: string; name: string; className?: string }) {
  const { ids } = useCompare();
  const on = ids.includes(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => compare.toggle(id, name)}
      className={cx(
        "btn btn-sm gap-1.5 px-2.5",
        on ? "btn-secondary border-harbor bg-harbor-wash text-harbor-ink" : "btn-quiet",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "grid size-[1.125rem] place-items-center rounded-[4px] border-[1.5px]",
          on ? "border-harbor bg-harbor text-card" : "border-line-3 bg-card",
        )}
      >
        {on ? <Icon name="check" size={14} /> : null}
      </span>
      Compare
      <span className="sr-only"> {name}</span>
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
  if (picks.length === 0) return live;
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

/** Trip detail: the toggle plus a direct way into the comparison once two are picked. */
export function CompareInline({ id, name }: { id: string; name: string }) {
  const { ids, notice } = useCompare();
  const db = useDb();
  const valid = db ? ids.filter((x) => tripView(db, x)?.pkg.status === "published") : [];
  const refused = notice.startsWith("You can compare up to");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <CompareToggle id={id} name={name} />
      {valid.length >= 2 ? (
        <Link href={compareHref(valid)} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-harbor underline-offset-4 hover:underline">
          Compare {valid.length} trips
          <Icon name="arrow-right" size={16} />
        </Link>
      ) : (
        <span className="text-sm text-ink-3">Pick 2 or 3 trips to compare them side by side.</span>
      )}
      <p role="status" className={cx("text-sm", refused ? "basis-full font-semibold text-danger" : "sr-only")}>
        {refused ? notice : ""}
      </p>
    </div>
  );
}
