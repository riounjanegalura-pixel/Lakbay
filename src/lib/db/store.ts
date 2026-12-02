"use client";

import { useSyncExternalStore } from "react";
import { reconcile } from "./actions";
import { migrate, parseSaved } from "./migrate";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const KEY = "tripmate.db.v1";

let state: DbState | null = null;
let loaded = false;
let lastRaw: string | null = null; // the last saved text this tab wrote or read
const listeners = new Set<() => void>();

function persist(next: DbState) {
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(KEY, raw);
    lastRaw = raw;
  } catch {
    // Storage full or blocked: keep working in memory for this tab.
  }
}

function load(): DbState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      lastRaw = raw;
      const saved: unknown = JSON.parse(raw);
      const parsed = migrate(saved);
      if (parsed) {
        // Older saved data was upgraded: save it in the current shape.
        if (parsed !== saved) persist(parsed);
        return reconcile(parsed);
      }
    }
  } catch {
    // Corrupt text or storage blocked: fall through to a fresh seed.
  }
  // Missing, corrupt or unknown-version data: start from a fresh seed.
  const fresh = createSeed();
  persist(fresh);
  return fresh;
}

function ensure(): DbState {
  if (!loaded) {
    state = load();
    loaded = true;
  }
  return state as DbState;
}

/** Re-read the saved state so an action never runs on a stale in-memory copy. */
function refreshFromStorage(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw || raw === lastRaw) return false;
    const parsed = parseSaved(raw);
    if (!parsed) return false; // unusable text: keep the in-memory copy
    state = parsed;
    lastRaw = raw;
    return true;
  } catch {
    return false; // keep the in-memory copy
  }
}

function emit() {
  listeners.forEach((l) => l());
}

/** Run a pure action against the current state and save the result. */
export function commit<T>(fn: (s: DbState) => { state: DbState; result: T }): T {
  // Another tab may have saved since our last event: take its data, and show it, even if this action is refused.
  if (refreshFromStorage()) emit();
  tick(); // expire lapsed holds first, and keep that even if the action is refused
  const { state: next, result } = fn(ensure());
  state = next;
  persist(next);
  emit();
  return result;
}

export function resetDb() {
  state = createSeed();
  loaded = true;
  persist(state);
  emit();
}

export function tick() {
  const cur = ensure();
  const next = reconcile(cur);
  if (next !== cur) {
    state = next;
    persist(next);
    emit();
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    const parsed = parseSaved(e.newValue);
    if (!parsed) return; // cleared or unusable: keep the in-memory copy
    state = parsed;
    lastRaw = e.newValue;
    emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Subscribe to the database. Returns null on the server and on the first
 * client render (localStorage is client-only), so render a loading state.
 */
export function useDb(): DbState | null {
  return useSyncExternalStore(
    subscribe,
    () => ensure(),
    () => null,
  );
}
