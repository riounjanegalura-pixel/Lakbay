"use client";

import { useSyncExternalStore } from "react";
import { reconcile, stableIds } from "./actions";
import { migrate, parseSaved } from "./migrate";
import { createSeed } from "./seed";
import { createSync, markApplied, once, shared, supabaseConfig, type Op, type SyncStatus } from "./sync";
import { RuleError, type DbState } from "./types";

const KEY = "tripmate.db.v1";
/** Side key holding the last saved text that was replaced by a fresh seed, so it is not lost. */
const BACKUP_KEY = "lakbay.db.backup";
/** The data as it was before the first demo clock jump, so Revert can bring it back. This browser only. */
const SNAP_KEY = "lakbay.demo.snapshot";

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
          dropStaleSnapshot(next);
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

/** Whether a change touches what other devices see. Signing in or out alone does not. */
function changesShared(before: DbState, after: DbState): boolean {
  return JSON.stringify(shared(before)) !== JSON.stringify(shared(after));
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

/**
 * Run a pure action against the current state and save the result.
 * `counted` false keeps it out of the demo snapshot's change count (the demo clock's own jumps).
 */
export function commit<T>(fn: (s: DbState) => { state: DbState; result: T }, counted = true): T {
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
  if (counted) countDemoChange(before, made);
  emit();
  if (sent) share(once(run.salt, (s) => run(s).state));
  return result;
}

export function resetDb() {
  const fresh = createSeed();
  state = fresh;
  loaded = true;
  persist(fresh);
  notices = NO_NOTICES; // they were about the data just replaced
  dropDemoSnapshot(); // it was of the data just replaced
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
    if (changesShared(cur, next)) share(reconcile);
  }
}

// DEMO SNAPSHOT: the data before the first demo clock jump, kept beside the data in this browser.
// `changes` counts the commits saved since, so Revert can say how many it drops.

type DemoSnapshot = { at: string; state: DbState; changes: number };
export type DemoSnapshotInfo = { at: string; changes: number };

let snapInfo: DemoSnapshotInfo | null = null;
let snapLoaded = false;

/** The saved snapshot, or null when there is none or it cannot be used (bad text, data this version cannot read). */
function readSnapshot(raw: string | null): DemoSnapshot | null {
  if (!raw) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return null;
    const { at, state: data, changes } = saved as Record<string, unknown>;
    if (typeof at !== "string" || typeof changes !== "number") return null;
    const parsed = migrate(data); // the same upgrade path as the saved data
    return parsed ? { at, state: parsed, changes } : null;
  } catch {
    return null;
  }
}

function storedSnapshot(): DemoSnapshot | null {
  try {
    return readSnapshot(localStorage.getItem(SNAP_KEY));
  } catch {
    return null; // storage blocked
  }
}

/** Remember what the hook shows; a new object only when it changed, so React does not loop. */
function setSnapInfo(next: DemoSnapshotInfo | null): boolean {
  snapLoaded = true;
  if (snapInfo === next || (snapInfo && next && snapInfo.at === next.at && snapInfo.changes === next.changes)) return false;
  snapInfo = next;
  return true;
}

function infoOf(s: DemoSnapshot | null): DemoSnapshotInfo | null {
  return s ? { at: s.at, changes: s.changes } : null;
}

function writeSnapshot(s: DemoSnapshot) {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked: show what is still stored. A failed count update leaves the
    // stored snapshot usable (only its count is stale); a failed first save leaves none.
    setSnapInfo(infoOf(storedSnapshot()));
    return;
  }
  setSnapInfo(infoOf(s));
}

/** Remove the snapshot without telling subscribers; callers emit. */
function dropDemoSnapshot() {
  try {
    localStorage.removeItem(SNAP_KEY);
  } catch {
    // Storage blocked: nothing was saved there either.
  }
  setSnapInfo(null);
}

/** One more change since the snapshot, if there is one and the change touched shared data. */
function countDemoChange(before: DbState, after: DbState) {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SNAP_KEY);
  } catch {
    return;
  }
  if (!raw || !changesShared(before, after)) return;
  // Read from storage, not memory: another tab may have counted since.
  const snap = readSnapshot(raw);
  if (snap) writeSnapshot({ ...snap, changes: snap.changes + 1 });
}

/**
 * Save the data as it is now, before a clock jump. A jump from real time (offset 0) always takes a
 * fresh snapshot; a jump while already shifted keeps the one that exists.
 */
export function takeDemoSnapshot() {
  refreshFromStorage(); // another tab's latest data, not a stale copy
  if (ensure().demoOffsetMs > 0 && storedSnapshot()) return;
  writeSnapshot({ at: new Date().toISOString(), state: shared(ensure()), changes: 0 });
  emit();
}

export function clearDemoSnapshot() {
  dropDemoSnapshot();
  emit();
}

/**
 * Put back the data saved before the first clock jump, with the clock at the real time.
 * The signed-in user stays signed in when the restored data has them. Like a reset, the
 * restored data replaces the shared data, for every device.
 */
export function revertDemo(): boolean {
  const snap = storedSnapshot();
  if (!snap) {
    // No saved copy here (synced offset, older offset, failed save): only the clock goes back, data stays.
    setSnapInfo(null);
    commit((s) => ({ state: { ...s, demoOffsetMs: 0 }, result: undefined }), false);
    return false;
  }
  const me = ensure().sessionUserId;
  const keep = (s: DbState): DbState => ({ ...s, sessionUserId: s.users.some((u) => u.id === me) ? me : null });
  const restored: DbState = { ...snap.state, demoOffsetMs: 0 };
  // Named like a commit's change, so a resend after a lost reply does not replace newer data twice.
  const id = remote ? stableIds((s: DbState) => s).salt : null;
  const next = keep(id ? markApplied(restored, id) : restored);
  state = next;
  loaded = true;
  persist(next);
  notices = NO_NOTICES; // they were about the data just replaced
  dropDemoSnapshot();
  emit();
  if (remote && id) {
    const base = shared(next);
    // Keep whoever is signed in on this device when the sync replays it on newer shared data.
    share(once(id, (s) => ({ ...structuredClone(base), sessionUserId: base.users.some((u) => u.id === s.sessionUserId) ? s.sessionUserId : null })));
  }
  return true;
}

/** Data arrived at real time: a snapshot cannot outlive the shifted period. */
function dropStaleSnapshot(data: DbState) {
  if (data.demoOffsetMs === 0 && storedSnapshot()) dropDemoSnapshot();
}

/** The demo snapshot's time and change count, or null when there is none. Null on the server. */
export function useDemoSnapshot(): DemoSnapshotInfo | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      if (!snapLoaded) setSnapInfo(infoOf(storedSnapshot()));
      return snapInfo;
    },
    () => null,
  );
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

/** One window listener for all subscribers: attached with the first, removed with the last. */
function onStorage(e: StorageEvent) {
  if (e.key === SNAP_KEY) {
    if (setSnapInfo(infoOf(readSnapshot(e.newValue)))) emit();
    return;
  }
  if (e.key !== KEY) return;
  const parsed = parseSaved(e.newValue);
  if (!parsed) return; // cleared or unusable: keep the in-memory copy
  state = parsed;
  lastRaw = e.newValue;
  dropStaleSnapshot(parsed);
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
      snapLoaded = false; // unwatched now: read it again from storage next time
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

/** Changes this tab made that were dropped during sync, oldest first. Empty on the server. */
export function useSyncNotices(): SyncNotice[] {
  return useSyncExternalStore(
    subscribe,
    () => notices,
    () => NO_NOTICES,
  );
}
