"use client";

/**
 * PANEL MODE (demo only). Everything demo-only lives in this folder and is mounted once
 * from the root layout. Delete the folder and that one import to remove it.
 *
 * Nothing shows until the secret is typed (see panel-store.ts). Then a small tab sits on
 * the right edge; it opens walkthroughs, every screen, and the user, clock and data controls.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { currentUser, nowOf, repo, useDb, type Role } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Tabs } from "@/components/ui/tabs";
import { useNow } from "@/components/ui/use-now";
import { offsetLabel, openRevert } from "./demo-clock";
import { FLOWS, type Run } from "./flows";
import { SECRET, setPanel, unlockPanel, usePanel } from "./panel-store";
import { TOUR } from "./tour";

const TYPING = "input, textarea, select, [contenteditable='true']";
const HOME: Record<Role, string> = { traveler: "/trips", organizer: "/organizer", admin: "/admin" };
const ROLE: Record<Role, string> = { traveler: "Traveler", organizer: "Organizer", admin: "Admin" };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function DemoControls() {
  const db = useDb();
  const now = useNow();
  const router = useRouter();
  const { on, run } = usePanel();
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const user = db ? currentUser(db) : null;
  const shifted = db ? db.demoOffsetMs > 0 : false;

  // The secret: typed outside a text box, or ?panel=<secret> on any address (for phones).
  useEffect(() => {
    const unlock = () => {
      unlockPanel();
      setOpen(true);
    };
    const url = new URL(location.href);
    if (url.searchParams.get("panel") === SECRET) {
      url.searchParams.delete("panel");
      history.replaceState(history.state, "", url);
      unlock();
    }
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      // Browser autofill and password managers send keydown events with no `key`: ignore them.
      if (typeof e.key !== "string" || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || (e.target as Element).closest?.(TYPING)) return;
      typed = (typed + e.key.toLowerCase()).slice(-SECRET.length);
      if (typed === SECRET) unlock();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!on) return null;

  const close = () => {
    setOpen(false);
    setConfirmReset(false);
    setWhy(null);
  };
  const go = (who: string | null | undefined, href: string) => {
    if (who === null) repo.signOut();
    else if (who) repo.switchUser(who);
    close();
    router.push(href);
  };

  const flow = FLOWS.find((f) => f.id === run?.flow);
  const step = run && flow ? flow.steps[run.step] : undefined;
  const show = (next: Run) => {
    const target = db && FLOWS.find((f) => f.id === next.flow)?.steps[next.step];
    const href = target?.href(db!, next);
    if (!target || !href) return;
    setPanel({ on: true, run: next });
    setHidden(false);
    go(target.as(db!, next), href);
  };
  const nextRun = run && flow && run.step + 1 < flow.steps.length ? { ...run, step: run.step + 1 } : null;
  const nextReady = !!(db && flow && nextRun && flow.steps[nextRun.step].href(db, nextRun));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Panel mode"
        className="fixed right-0 top-1/2 z-40 min-h-11 min-w-9 pointer-coarse:min-w-11 rounded-l-md bg-ink px-1.5 font-mono text-xs font-semibold text-card opacity-80 shadow-lift hover:opacity-100"
      >
        QA
      </button>

      {db && run && flow && step && !hidden ? (
        <section
          aria-label="Walkthrough"
          className="fixed inset-x-2 top-2 z-40 rounded-lg bg-ink p-3 text-card shadow-lift sm:inset-x-auto sm:bottom-4 sm:right-12 sm:top-auto sm:w-88"
        >
          <p className="font-mono text-xs opacity-80">
            {flow.title} · step {run.step + 1} of {flow.steps.length}
          </p>
          <p className="mt-1 text-sm">
            <strong>{step.who}.</strong> {step.say}
          </p>
          {nextRun && !nextReady ? <p className="mt-1 text-xs opacity-80">Next opens once this step is done.</p> : null}
          <div className="mt-2 flex flex-wrap gap-2 text-ink">
            <Button size="sm" onClick={() => show({ ...run, step: run.step - 1 })} disabled={run.step === 0}>
              Back
            </Button>
            {nextRun ? (
              <Button size="sm" variant="primary" onClick={() => show(nextRun)} disabled={!nextReady}>
                Next step
              </Button>
            ) : (
              <Button size="sm" variant="primary" onClick={() => setPanel({ on: true, run: null })}>
                Finish
              </Button>
            )}
            <Button size="sm" onClick={() => setHidden(true)}>
              Hide
            </Button>
          </div>
        </section>
      ) : null}

      <Sheet open={open} onClose={close} title="Panel mode" description="For showing every flow from both sides. Travelers never see this.">
        {db && now ? (
          <Tabs
            fill
            label="Panel mode"
            items={[
              {
                id: "flows",
                label: "Walkthroughs",
                content: (
                  <div className="space-y-2 text-ink">
                    {run && flow && hidden ? (
                      <Button size="sm" variant="primary" onClick={() => { setHidden(false); close(); }}>
                        Back to {flow.title}
                      </Button>
                    ) : null}
                    {why ? (
                      <p role="alert" className="font-semibold">
                        {why}
                      </p>
                    ) : null}
                    <ul className="grid gap-1.5">
                      {FLOWS.map((f) => (
                        <li key={f.id}>
                          <button
                            type="button"
                            onClick={() => {
                              const about = f.start(db);
                              if (typeof about === "string") return setWhy(about);
                              show({ flow: f.id, step: 0, since: nowOf(db).toISOString(), ...about });
                            }}
                            className="w-full rounded-md border border-line-2 bg-card px-3 py-2 text-left"
                          >
                            <span className="block font-semibold">{f.title}</span>
                            <span className="block text-sm text-ink-3">
                              {f.about} {f.steps.length} steps.
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ),
              },
              {
                id: "screens",
                label: "Screens",
                content: (
          <div className="space-y-6 text-ink">
            <p className="text-sm text-ink-2">Every screen, modal and notification. Each stop signs in as the right person and opens the page.</p>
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
                <Button size="sm" variant="quiet" onClick={() => { close(); openRevert(); }} disabled={!shifted}>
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
                          onClick={() => href && go(s.as(db), href)}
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
                ),
              },
              {
                id: "controls",
                label: "Controls",
                content: (
          <div className="space-y-6 text-ink">
            <p className="text-sm">
              Signed in as <strong>{user ? `${user.name} · ${ROLE[user.role]}` : "nobody"}</strong>
            </p>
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
                <Button size="sm" variant="quiet" onClick={() => { close(); openRevert(); }} disabled={!shifted}>
                  Back to real time
                </Button>
              </div>
            </section>

            <section aria-labelledby="demo-data">
              <h3 id="demo-data" className="text-base font-semibold">
                Sample data
              </h3>
              <p className="mt-1 text-sm text-ink-2">Reset brings back the original trips and bookings, for everyone sharing this data.</p>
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
            <Button size="sm" variant="quiet" onClick={() => { setPanel({ on: false, run: null }); close(); }}>
              Turn panel mode off
            </Button>
          </div>
                ),
              },
            ]}
          />
        ) : null}
      </Sheet>
    </>
  );
}
