"use client";

/** Panel mode: on or off, and the walkthrough being shown. Kept in this browser only, never shared. */
import { useSyncExternalStore } from "react";
import type { Run } from "./flows";

/** Type this anywhere outside a text box, or add ?panel=<this> to the address. Hidden, not secure. */
export const SECRET = "lakbayqa";

const KEY = "lakbay.panel";
export type Panel = { on: boolean; run: Run | null };
const OFF: Panel = { on: false, run: null };

let cache: { raw: string | null; value: Panel } = { raw: null, value: OFF };
const listeners = new Set<() => void>();

function read(): Panel {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: panel mode stays off.
  }
  if (raw !== cache.raw) {
    let value = OFF;
    try {
      if (raw) value = JSON.parse(raw) as Panel;
    } catch {
      // Unreadable: off.
    }
    cache = { raw, value };
  }
  return cache.value;
}

export function setPanel(next: Panel) {
  try {
    if (next.on) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing to keep.
  }
  listeners.forEach((l) => l());
}

/** Turns panel mode on, keeping any walkthrough already running. */
export const unlockPanel = () => setPanel({ on: true, run: read().run });

export function usePanel(): Panel {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => OFF,
  );
}
