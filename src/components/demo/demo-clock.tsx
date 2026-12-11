"use client";

/**
 * The demo clock pill and its revert sheet (demo only, mounted beside DemoControls).
 * Shifted: dark, with the one orange Revert. Not shifted: quiet, green dot, "Real time".
 * `openRevert` lets the panel's own buttons open the same sheet.
 */
import { useRef, useState, useSyncExternalStore } from "react";
import { repo, useDb, useDemoSnapshot } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Sheet } from "@/components/ui/sheet";
import { useNow } from "@/components/ui/use-now";
import { usePanel } from "./panel-store";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function offsetLabel(ms: number): string {
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return `+${d > 0 ? `${d}d ` : ""}${h}h`;
}

let sheetOpen = false;
const listeners = new Set<() => void>();
const setSheet = (v: boolean) => {
  sheetOpen = v;
  listeners.forEach((l) => l());
};
export const openRevert = () => setSheet(true);

function useRevertOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sheetOpen,
    () => false,
  );
}

export function DemoClock() {
  const { on, run } = usePanel();
  const db = useDb();
  const now = useNow();
  const snap = useDemoSnapshot();
  const open = useRevertOpen();
  const [said, setSaid] = useState("");
  const pill = useRef<HTMLElement>(null);

  const show = on && !!db && !!now;
  const shifted = !!db && db.demoOffsetMs > 0;
  const offset = offsetLabel(db?.demoOffsetMs ?? 0);
  const n = snap?.changes ?? 0;

  return (
    <>
      {show && now ? (
      <section
        ref={pill}
        tabIndex={-1}
        aria-label="Demo time"
        className={cx(
          "fixed bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] left-2 right-14 z-30 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-sm shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 sm:left-auto sm:w-max sm:max-w-[calc(100vw-4.5rem)]",
          run ? "sm:bottom-44" : "sm:bottom-4",
          shifted ? "bg-ink text-card" : "border border-line-2 bg-card text-ink-2",
        )}
      >
        {shifted ? null : <span aria-hidden className="size-2 shrink-0 rounded-full bg-harbor" />}
        <span className="font-mono tabular font-semibold">{formatDateTime(now)}</span>
        <span className="font-mono text-xs">{shifted ? offset : "Real time"}</span>
        {shifted ? (
          <Button size="sm" variant="primary" className="ml-auto min-h-11" onClick={openRevert}>
            Revert
          </Button>
        ) : null}
      </section>
      ) : null}
      <p role="status" className="sr-only">
        {said}
      </p>
      {said ? (
        <p aria-hidden className="fixed left-2 right-14 top-2 z-30 rounded-md bg-ink px-3 py-1.5 text-sm text-card shadow-lift sm:left-auto">
          {said}
        </p>
      ) : null}
      <Sheet
        open={show && open && shifted}
        onClose={() => setSheet(false)}
        title={snap ? `Revert to ${formatDateTime(new Date(snap.at))}?` : "Go back to real time?"}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" className="min-h-11" onClick={() => setSheet(false)}>
              Stay at {offset.replace(/ 0h$/, "")}
            </Button>
            <Button
              variant="primary"
              className="min-h-11"
              onClick={() => {
                const restored = repo.revertDemo();
                setSheet(false);
                setSaid(
                  restored
                    ? "Reverted. Data and clock are back to real time."
                    : "Clock back to real time. No saved copy of the data was found here, so the data stays as it is.",
                );
                setTimeout(() => pill.current?.focus(), 0);
                setTimeout(() => setSaid(""), 6000);
              }}
            >
              {snap ? "Revert data and clock" : "Back to real time"}
            </Button>
          </div>
        }
      >
        {snap ? (
          <>
            <p className="text-ink">
              Everything returns to how it was before the clock moved: held seats, open balances, and bookings the clock cancelled.
            </p>
            <p className="mt-3 rounded-md bg-danger-wash px-3 py-2 text-sm font-semibold text-danger">
              You made {n} {n === 1 ? "change" : "changes"} since then on this device. They will be dropped, and so will changes made on other devices.
            </p>
          </>
        ) : (
          <p className="text-ink">
            The clock goes back to real time. No saved copy of the data was found here, so the data stays as it is, including anything the clock already changed.
          </p>
        )}
      </Sheet>
    </>
  );
}
