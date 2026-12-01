"use client";

import { useSyncExternalStore } from "react";

/**
 * The trips a traveler picked to compare. UI state, not data: it lives in
 * sessionStorage so it survives browsing and reloads in this tab, and is gone
 * when the tab closes. /compare reads its own ids from the URL.
 */
export const MAX_COMPARE = 3;
const KEY = "tripmate.compare.v1";

export interface CompareState {
  ids: string[];
  /** Last refusal or confirmation, shown in the tray's live region. */
  notice: string;
}

const EMPTY: CompareState = { ids: [], notice: "" };
let state: CompareState | null = null;
const listeners = new Set<() => void>();

function load(): CompareState {
  try {
    const raw = sessionStorage.getItem(KEY);
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(ids)) return { ids: ids.filter((x): x is string => typeof x === "string").slice(0, MAX_COMPARE), notice: "" };
  } catch {
    // Blocked storage: start empty, keep working in memory.
  }
  return EMPTY;
}

function get(): CompareState {
  if (!state) state = load();
  return state;
}

function set(next: CompareState) {
  state = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next.ids));
  } catch {
    // In-memory only.
  }
  listeners.forEach((l) => l());
}

export type ToggleResult = "added" | "removed" | "full";

export const compare = {
  toggle(id: string, name: string): ToggleResult {
    const cur = get();
    if (cur.ids.includes(id)) {
      set({ ids: cur.ids.filter((x) => x !== id), notice: `${name} removed from compare.` });
      return "removed";
    }
    if (cur.ids.length >= MAX_COMPARE) {
      set({ ...cur, notice: `You can compare up to ${MAX_COMPARE} trips. Remove one to add ${name}.` });
      return "full";
    }
    set({ ids: [...cur.ids, id], notice: `${name} added to compare.` });
    return "added";
  },
  remove(id: string) {
    const cur = get();
    set({ ids: cur.ids.filter((x) => x !== id), notice: "" });
  },
  replace(ids: string[]) {
    set({ ids: ids.slice(0, MAX_COMPARE), notice: "" });
  },
  clear() {
    set({ ids: [], notice: "" });
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Empty on the server and the first client render, then the tab's picks. */
export function useCompare(): CompareState {
  return useSyncExternalStore(subscribe, get, () => EMPTY);
}
