"use client";

import Link from "next/link";
import { currentUser, repo, savedTripIds, useDb } from "@/lib/db/repo";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";

/**
 * Save a trip to decide on later. Signed out it leads to sign in; organizers and
 * admins don't get it.
 */
/** A short buzz where the browser allows it (Android Chrome; iPhone Safari does not), never with reduced motion. */
function buzz() {
  if (typeof navigator === "undefined" || !navigator.vibrate) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  navigator.vibrate(10);
}

export function SaveToggle({ id, name, className }: { id: string; name: string; className?: string }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  if (user && user.role !== "traveler") return null;
  if (db && !user) {
    return (
      <Link href={`/login?next=/trips/${id}`} className={cx("btn btn-sm btn-quiet gap-1.5 px-2.5 no-underline", className)}>
        <Icon name="heart" size={18} />
        Save
        <span className="sr-only"> {name} (sign in first)</span>
      </Link>
    );
  }
  const on = db && user ? savedTripIds(db, user.id).includes(id) : false;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        if (!user) return;
        buzz();
        repo.toggleSavedTrip({ userId: user.id, packageId: id });
      }}
      className={cx("btn btn-sm gap-1.5 px-2.5", on ? "btn-secondary border-harbor bg-harbor-wash text-harbor-ink" : "btn-quiet", className)}
    >
      <Icon name="heart" size={18} className={cx("save-heart", on && "fill-current")} />
      {on ? "Saved" : "Save"}
      <span className="sr-only"> {name}</span>
    </button>
  );
}

/** "All trips" and "Saved" tabs, for signed-in travelers. */
export function TripTabs({ active, className }: { active: "all" | "saved"; className?: string }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  if (!db || user?.role !== "traveler") return null;
  const count = savedTripIds(db, user.id).length;
  const tab = (href: string, on: boolean) =>
    cx(
      "inline-flex min-h-11 items-center gap-1.5 border-b-2 px-1 font-semibold no-underline",
      on ? "border-harbor text-ink" : "border-transparent text-ink-3 hover:text-ink",
    );
  return (
    <nav aria-label="Trip lists" className={cx("flex gap-5 border-b border-line", className)}>
      <Link href="/trips" aria-current={active === "all" ? "page" : undefined} className={tab("/trips", active === "all")}>
        All trips
      </Link>
      <Link href="/saved" aria-current={active === "saved" ? "page" : undefined} className={tab("/saved", active === "saved")}>
        Saved trips
        <span className="font-mono text-sm tabular text-ink-3">{count}</span>
      </Link>
    </nav>
  );
}
