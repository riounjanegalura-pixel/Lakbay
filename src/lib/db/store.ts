"use client";

import { useSyncExternalStore } from "react";
import { reconcile, withIds, type IdTape } from "./actions";
import { migrate, parseSaved } from "./migrate";
import { createSeed } from "./seed";
import { createSync, shared, supabaseConfig, type Op, type SyncStatus } from "./sync";
import { RuleError, type DbState } from "./types";

const KEY = "tripmate.db.v1";
/** Side key holding the last saved text that was replaced by a fresh seed, so it is not lost. */
const BACKUP_KEY = "lakbay.db.backup";

let state: DbState | null = null;
let loaded = false;
let lastRaw: string | null = null; // the last saved text this tab wrote or read
const listeners = new Set<() => void>();

const POLL_MS = 3000;

export type SaveProblem = "dropped" | "offline" | "full";
let problem: SaveProblem | null = null;
const problemListeners = new Set<() => void>();

function report(next: SaveProblem | null) {
  if (problem === next) return;
  problem = next;
  problemListeners.forEach((l) => l());
}

/** A refused change stays on screen until dismissed; "offline" clears itself once saved. */
function onSync(status: SyncStatus) {
  if (status !== "ok") report(status);
  else if (problem === "offline") report(null);
}

export const dismissSaveProblem = () => report(null);

export function useSaveProblem(): SaveProblem | null {
  return useSyncExternalStore(
    (l) => {
      problemListeners.add(l);
      return () => problemListeners.delete(l);
    },
    () => problem,
    () => null,
  );
}
// Written out in full so Next.js can inline them into the browser bundle.
const config = supabaseConfig(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);
/** Null unless Supabase is set up: the app then stays browser-only. */
const remote = config
  ? createSync(
      config,
      {
        get: () => ensure(),
        set: (next) => {
          state = next;
          loaded = true;
          persist(next);
          emit();
        },
      },
      undefined,
      // The server picks out which of these are worth an email.
      (ids) => void fetch("/api/mail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.slice(0, 20) }) }).catch(() => {}),
      onSync,
    )
  : null;
let poll: ReturnType<typeof setInterval> | null = null;

/** Send a saved change to the other devices. Signing in or out alone is not sent. */
function share(before: DbState, after: DbState, op: Op) {
  if (!remote || JSON.stringify(shared(before)) === JSON.stringify(shared(after))) return;
  remote.queue(op);
  void remote.run();
}

function persist(next: DbState) {
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(KEY, raw);
    lastRaw = raw;
  } catch {
    // Storage full or blocked: keep working in memory for this tab, and say so.
    report("full");
  }
}

/** Keep unusable saved text under a side key before a fresh seed overwrites it. */
function backup(raw: string | null) {
  if (!raw) return;
  try {
    localStorage.setItem(BACKUP_KEY, raw);
  } catch {
    // Storage full or blocked: nothing more we can do.
  }
}

/** Replace unusable data with a fresh seed, keeping the old text as a backup. */
function reseed(raw: string | null): DbState {
  backup(raw);
  const fresh = createSeed();
  persist(fresh);
  return fresh;
}

function load(): DbState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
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
  return reseed(raw);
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
  try {
    tick(); // expire lapsed holds first, and keep that even if the action is refused
  } catch {
    // Data (e.g. from another tab) that passed the shape check but breaks reconcile:
    // fall back to a fresh seed the way load() does, keeping the old text as a backup.
    // Show the reset, then refuse: the user's action was meant for the old data, not the sample data.
    state = reseed(lastRaw);
    loaded = true;
    emit();
    throw new RuleError("Saved data could not be used and was reset to the sample data. Try again.");
  }
  const before = ensure();
  const ids: IdTape = {};
  const { state: next, result } = withIds(ids, () => fn(before));
  state = next;
  persist(next);
  emit();
  share(before, next, (s) => withIds(ids, () => fn(s).state));
  return result;
}

export function resetDb() {
  const fresh = createSeed();
  state = fresh;
  loaded = true;
  persist(fresh);
  emit();
  if (remote) {
    remote.queue(() => structuredClone(fresh));
    void remote.run();
  }
}

export function tick() {
  const cur = ensure();
  const next = reconcile(cur);
  if (next !== cur) {
    state = next;
    persist(next);
    emit();
    share(cur, next, reconcile);
  }
}

/** One window listener for all subscribers: attached with the first, removed with the last. */
function onStorage(e: StorageEvent) {
  if (e.key !== KEY) return;
  const parsed = parseSaved(e.newValue);
  if (!parsed) return; // cleared or unusable: keep the in-memory copy
  state = parsed;
  lastRaw = e.newValue;
  emit();
}

function subscribe(l: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("storage", onStorage);
    if (remote) {
      void remote.run();
      poll = setInterval(() => {
        if (typeof document === "undefined" || !document.hidden) void remote.run();
      }, POLL_MS);
    }
  }
  listeners.add(l);
  return () => {
    if (!listeners.delete(l)) return;
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      if (poll) clearInterval(poll);
      poll = null;
    }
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
