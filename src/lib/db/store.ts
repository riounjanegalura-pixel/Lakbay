"use client";

import { useSyncExternalStore } from "react";
import { reconcile, stableIds } from "./actions";
import { migrate, parseSaved } from "./migrate";
import { createSeed } from "./seed";
import { SEEN_EVERY_MS, createSync, endIfIdle, markApplied, markSeen, once, shared, supabaseConfig, type Op, type SyncStatus, dropLegacySession } from "./sync";
import { RuleError, type DbState } from "./types";

const KEY = "tripmate.db.v1";
/** Side key holding the last saved text that was replaced by a fresh seed, so it is not lost. */
const BACKUP_KEY = "lakbay.db.backup";

let state: DbState | null = null;
let loaded = false;
let lastRaw: string | null = null; // the last saved text this tab wrote or read
const listeners = new Set<() => void>();

/** A change of this tab that newer shared data refused. Kept in memory only: per tab, never saved or shared. */
export type SyncNotice = { id: number; reason: string };
const NO_NOTICES: SyncNotice[] = [];
let notices: SyncNotice[] = NO_NOTICES;
let noticeSeq = 0;

const POLL_MS = 3000;
const SYNC_WAIT_MS = 4000;

export type SaveProblem = "offline" | "full";
let problem: SaveProblem | null = null;
const problemListeners = new Set<() => void>();

function report(next: SaveProblem | null) {
  if (problem === next) return;
  problem = next;
  problemListeners.forEach((l) => l());
}

/** A refused change is reported with its reason through `dropped`; "offline" clears itself once saved. */
function onSync(status: SyncStatus) {
  if (status === "ok") heard = true;
  if (status === "offline") report(status);
  else if (status === "ok" && problem === "offline") report(null);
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
        dropped: (reason) => reportDropped(reason),
      },
      undefined,
      // The server picks out which of these are worth an email.
      (ids) => void fetch("/api/mail", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.slice(0, 20) }) }).catch(() => {}),
      onSync,
    )
  : null;
let poll: ReturnType<typeof setInterval> | null = null;

/**
 * True once this page has heard from the shared data (or gave up waiting). Before that, a new browser only has
 * the sample data, so a form that looks an account up would say the email or password is wrong.
 */
let synced = !remote;
/** True once a pull from the shared data has worked. Without it, accounts made on other devices are unknown here. */
let heard = !remote;
export const heardFromShared = () => heard;
function markSynced() {
  if (synced) return;
  synced = true;
  emit();
}

/** Whether a change touches what other devices see. Signing in or out alone does not. */
function changesShared(before: DbState, after: DbState): boolean {
  return JSON.stringify(shared(before)) !== JSON.stringify(shared(after));
}

/**
 * Sends saved changes before the page is left. Gives the data as it stands then, or null when
 * something is still unsent (offline): leaving would lose it.
 */
export async function flush(): Promise<DbState | null> {
  await remote?.run();
  return remote?.unsent() ? null : ensure();
}

/** Send a saved change to the other devices. */
function share(op: Op) {
  if (!remote) return;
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
  const fresh = { ...createSeed(), sessionUserId: null }; // a new browser starts signed out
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
      const migrated = migrate(saved);
      if (migrated) {
        // A sign-in left for too long ends here; one made before the clock existed starts its clock now.
        const now = Date.now();
        const parsed = markSeen(endIfIdle(dropLegacySession(migrated), now), now);
        // Older saved data was upgraded or signed out: save it in the current shape.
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
  // One salt for this commit: a replay on newer shared data creates the same ids the UI already shows.
  const run = stableIds(fn);
  const { state: made, result } = run(before);
  // The salt also names the change. Recorded in the data from this first run, so it travels with
  // any push (this tab's or another tab's), and a replay on data that already holds it does nothing.
  const sent = !!remote && changesShared(before, made);
  const next = sent ? markApplied(made, run.salt) : made;
  state = next;
  persist(next);
  emit();
  if (sent) share(once(run.salt, (s) => run(s).state));
  return result;
}

export function tick() {
  const cur = ensure();
  const next = reconcile(cur);
  if (next !== cur) {
    state = next;
    persist(next);
    emit();
    if (changesShared(cur, next)) share(reconcile);
  }
}

/** Add a notice for a change that was not saved. Each drop gets its own notice. */
export function reportDropped(reason: string) {
  noticeSeq += 1;
  notices = [...notices, { id: noticeSeq, reason }];
  emit();
}

export function dismissNotice(id: number) {
  const next = notices.filter((n) => n.id !== id);
  if (next.length === notices.length) return;
  notices = next.length ? next : NO_NOTICES;
  emit();
}

let lastActivity = Date.now();
const noteActivity = () => {
  lastActivity = Date.now();
};

/**
 * Keeps the "last seen" time of the signed-in person while they are really here (page visible, something touched
 * in the last couple of minutes), and ends a sign-in without "keep me signed in" that was left too long.
 */
function touch() {
  const cur = ensure();
  const now = Date.now();
  const here = typeof document !== "undefined" && !document.hidden && now - lastActivity < 2 * SEEN_EVERY_MS;
  const next = endIfIdle(here ? markSeen(cur, now) : cur, now);
  if (next === cur) return;
  state = next;
  persist(next);
  if (next.sessionUserId !== cur.sessionUserId) emit();
}
let seenTimer: ReturnType<typeof setInterval> | null = null;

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
    for (const e of ["pointerdown", "keydown", "focus", "visibilitychange"]) window.addEventListener(e, noteActivity, true);
    noteActivity();
    touch();
    seenTimer = setInterval(touch, SEEN_EVERY_MS);
    if (remote) {
      void remote.run().finally(markSynced);
      // Offline or slow: do not keep a form waiting for the shared data forever.
      setTimeout(markSynced, SYNC_WAIT_MS);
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
      for (const e of ["pointerdown", "keydown", "focus", "visibilitychange"]) window.removeEventListener(e, noteActivity, true);
      if (seenTimer) clearInterval(seenTimer);
      seenTimer = null;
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

/** False until the shared data has arrived (or 4 seconds passed). Always false on the server. */
export function useSynced(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => synced,
    () => false,
  );
}

/** Changes this tab made that were dropped during sync, oldest first. Empty on the server. */
export function useSyncNotices(): SyncNotice[] {
  return useSyncExternalStore(
    subscribe,
    () => notices,
    () => NO_NOTICES,
  );
}
