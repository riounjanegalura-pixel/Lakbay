"use client";

import { nowOf, repo, useDb } from "@/lib/db/repo";
import { useEffect, useState } from "react";

const TICK_MS = 30_000;

/**
 * The app's "now" (real clock + demo offset). Re-renders every 30 s and asks
 * the store to apply time-driven rules (hold expiry, overdue, completion).
 * Returns null until the browser store has loaded.
 */
export function useNow(): Date | null {
  const db = useDb();
  const [, setTick] = useState(0);
  useEffect(() => {
    const step = () => {
      repo.tick();
      setTick((t) => t + 1);
    };
    const id = window.setInterval(step, TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") step();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return db ? nowOf(db) : null;
}
