"use client";

/**
 * DEMO CONTROLS. Everything demo-only lives in this folder and is mounted once
 * from the root layout. Delete the folder and that one import to remove it.
 *
 * Collapsed: a thin in-flow strip at the very top of the page. It never
 * floats, so it cannot cover navigation or the focused element.
 * Expanded: a native modal sheet with role switcher, clock and data reset.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { currentUser, repo, useDb, type Role } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useNow } from "@/components/ui/use-now";
import { TOUR } from "./tour";

const HOME: Record<Role, string> = { traveler: "/trips", organizer: "/organizer", admin: "/admin" };
const ROLE: Record<Role, string> = { traveler: "Traveler", organizer: "Organizer", admin: "Admin" };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function offsetLabel(ms: number): string {
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return `+${d > 0 ? `${d}d ` : ""}${h}h`;
}

export function DemoControls() {
  const db = useDb();
  const now = useNow();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tour, setTour] = useState(false);
  const user = db ? currentUser(db) : null;
  const shifted = db ? db.demoOffsetMs > 0 : false;

  const close = () => {
    setOpen(false);
    setConfirmReset(false);
  };

  return (
    // Sticky, so the shadcn sidebar (fixed, starting 2.75rem down) always sits right under it.
    <div className="sticky top-0 z-40 bg-ink text-card">
      <div className="flex min-h-11 items-center justify-between gap-3 px-4 text-sm sm:px-6">
        <p className="flex min-w-0 items-center gap-2">
          <span className="flex-none rounded-sm border border-card/40 px-1.5 font-mono text-xs font-semibold tracking-wider">
            DEMO
          </span>
          {user ? (
            <>
              {/* A long name is cut here (the full name is in the title and on the profile); the role always shows. */}
              <span className="min-w-0 truncate" title={user.name}>
                {user.name}
              </span>
              <span className="-ml-1 flex-none opacity-70">· {ROLE[user.role]}</span>
            </>
          ) : (
            <span className="truncate opacity-70">{db ? "Signed out" : "Loading sample data"}</span>
          )}
          {shifted && db ? (
            <span className="hidden flex-none font-mono text-xs opacity-80 sm:inline">clock {offsetLabel(db.demoOffsetMs)}</span>
          ) : null}
        </p>
        <button
          type="button"
          onClick={() => setTour(true)}
          aria-haspopup="dialog"
          disabled={!db}
          className="ml-auto inline-flex min-h-11 flex-none items-center gap-1.5 rounded-md px-2 font-semibold text-card underline-offset-4 hover:underline focus-visible:outline-card disabled:opacity-60"
        >
          QA tour
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          disabled={!db}
          className="inline-flex min-h-11 flex-none items-center gap-1.5 rounded-md px-2 font-semibold text-card underline-offset-4 hover:underline focus-visible:outline-card disabled:opacity-60"
        >
          <Icon name="sliders" size={16} />
          {/* Icon only on narrow phones, so a long role never runs into the buttons. */}
          <span className="max-[399px]:sr-only">Demo controls</span>
        </button>
      </div>

      <Sheet open={tour} onClose={() => setTour(false)} title="QA tour" description="Every screen, modal and notification. Each stop signs in as the right person and opens the page.">
        {db ? (
          <div className="space-y-6 text-ink">
            <section aria-labelledby="tour-make">
              <h3 id="tour-make" className="mb-2 text-base font-semibold">
                Make something happen
              </h3>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => repo.demoNotify()} disabled={!user}>
                  Send a test notification
                </Button>
                <Button size="sm" onClick={() => repo.demoFund()} disabled={user?.role !== "traveler"}>
                  Make a travel fund (traveler)
                </Button>
                <Button size="sm" onClick={() => repo.advanceDemoClock(7 * DAY)}>
                  Clock +7 days
                </Button>
                <Button size="sm" onClick={() => repo.advanceDemoClock(30 * DAY)}>
                  Clock +30 days
                </Button>
                <Button size="sm" variant="quiet" onClick={() => repo.resetDemoClock()} disabled={!shifted}>
                  Back to real time
                </Button>
              </div>
              <p className="mt-2 text-sm text-ink-2">Moving the clock shows holds expiring, balances going overdue, and the unpaid-balance cancellation a week before a trip.</p>
            </section>
            {TOUR.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <h3 className="mb-2 text-base font-semibold">{g.title}</h3>
                <ul className="grid gap-1.5">
                  {g.stops.map((s) => {
                    const href = s.href(db);
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          disabled={!href}
                          onClick={() => {
                            if (!href) return;
                            const who = s.as(db);
                            if (who === null) repo.signOut();
                            else if (who) repo.switchUser(who);
                            setTour(false);
                            router.push(href);
                          }}
                          className="w-full rounded-md border border-line-2 bg-card px-3 py-2 text-left disabled:opacity-50"
                        >
                          <span className="block font-semibold">{s.label}</span>
                          <span className="block text-sm text-ink-3">{href ? s.tryIt : "No booking in this state in the data. Reset the sample data."}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={open}
        onClose={close}
        title="Demo controls"
        description="For walking each flow from both sides. Not part of the product."
      >
        {db && now ? (
          <div className="space-y-6 text-ink">
            <section aria-labelledby="demo-users">
              <h3 id="demo-users" className="mb-2 text-base font-semibold">
                Switch user
              </h3>
              <ul className="grid gap-1.5">
                {db.users
                  .filter((u) => ["u_ana", "u_org1", "u_org2", "u_org3", "u_admin"].includes(u.id))
                  .map((u) => {
                    const org = db.organizers.find((o) => o.userId === u.id);
                    const on = u.id === user?.id;
                    return (
                      <li key={u.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            repo.switchUser(u.id);
                            close();
                            router.push(HOME[u.role]);
                          }}
                          className={cx(
                            "flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left",
                            on ? "border-harbor bg-harbor-wash" : "border-line-2 bg-card",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold">{u.name}</span>
                            <span className="block text-sm text-ink-3">
                              {ROLE[u.role]}
                              {org ? ` · ${org.brand}${org.verification !== "verified" ? " (unverified)" : ""}` : ""}
                            </span>
                          </span>
                          {on ? <Icon name="check" size={18} className="text-harbor" /> : null}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </section>

            <section aria-labelledby="demo-clock">
              <h3 id="demo-clock" className="text-base font-semibold">
                Demo clock
              </h3>
              <p className="mt-1 text-sm text-ink-2">
                Now: <span className="font-mono tabular font-semibold text-ink">{formatDateTime(now)}</span> Manila time
                {shifted ? <span className="font-mono"> ({offsetLabel(db.demoOffsetMs)})</span> : null}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => repo.advanceDemoClock(HOUR)}>
                  +1 hour
                </Button>
                <Button size="sm" onClick={() => repo.advanceDemoClock(DAY)}>
                  +1 day
                </Button>
                <Button size="sm" onClick={() => repo.advanceDemoClock(3 * DAY)}>
                  +3 days
                </Button>
                <Button size="sm" variant="quiet" onClick={() => repo.resetDemoClock()} disabled={!shifted}>
                  Back to real time
                </Button>
              </div>
            </section>

            <section aria-labelledby="demo-data">
              <h3 id="demo-data" className="text-base font-semibold">
                Sample data
              </h3>
              <p className="mt-1 text-sm text-ink-2">Changes are saved in this browser. Reset brings back the original trips and bookings.</p>
              {confirmReset ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Reset all sample data?</span>
                  <Button size="sm" variant="secondary" autoFocus onClick={() => setConfirmReset(false)}>
                    Keep my changes
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      repo.reset();
                      close();
                      router.push("/trips");
                    }}
                  >
                    Reset data
                  </Button>
                </div>
              ) : (
                <Button size="sm" className="mt-2" onClick={() => setConfirmReset(true)}>
                  Reset data
                </Button>
              )}
            </section>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
