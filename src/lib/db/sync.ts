/**
 * Optional sharing of the whole demo database through one Supabase row (see supabase/README.md).
 * Without the two NEXT_PUBLIC_SUPABASE_* values the app never touches the network.
 * This is demo-level: no login, and anyone with the public key can read and change the row.
 */
import { reconcile } from "./actions";
import { migrate } from "./migrate";
import { RuleError, type DbState } from "./types";

export type SupabaseConfig = { url: string; key: string };
/** A change made on this device, replayable on newer data. Throws when the newer data refuses it. */
export type Op = (s: DbState) => DbState;
export type Host = {
  get: () => DbState;
  set: (s: DbState) => void;
  /** A change made here was refused by newer shared data and will not be saved. `reason` is fit to show. */
  dropped?: (reason: string) => void;
};

/** Shown for a refusal that is not a RuleError: never the raw error text. */
const DROPPED_FALLBACK = "It no longer fits what changed on another device.";

function dropReason(e: unknown): string {
  return e instanceof RuleError ? e.message : DROPPED_FALLBACK;
}

/**
 * How many change ids the data keeps. An id must survive from the change's first run here until
 * its replay, which happens on this device's next successful sync. Only changes saved in between
 * can push it out, and a person makes one change per tap: more than 1000 changes saved while one
 * device waits (offline, or a few seconds for a lost reply) is far beyond real use of this demo,
 * while 1000 ten-letter ids keep the shared row small (about 13 KB).
 */
export const APPLIED_OPS_CAP = 1000;

export function hasApplied(s: DbState, opId: string): boolean {
  return Array.isArray(s.appliedOps) && s.appliedOps.includes(opId);
}

/** Record that the change `opId` is in this data, keeping only the latest APPLIED_OPS_CAP ids. */
export function markApplied(s: DbState, opId: string): DbState {
  const ids = Array.isArray(s.appliedOps) ? s.appliedOps.filter((x) => x !== opId) : [];
  return { ...s, appliedOps: [...ids, opId].slice(-APPLIED_OPS_CAP) };
}

/**
 * A change that runs at most once on any copy of the data: skipped, silently, when the data
 * already holds it (its save went through but the reply was lost, or another tab sent it).
 */
export function once(opId: string, apply: Op): Op {
  return (s) => (hasApplied(s, opId) ? s : markApplied(apply(s), opId));
}
/** What the person should know: a change was refused, changes are still waiting, or all is saved. */
export type SyncStatus = "dropped" | "offline" | "ok";

type Row = { version: number; data?: unknown };

const TABLE = "lakbay_state";
const ROW = "main";

export function supabaseConfig(url: string | undefined, key: string | undefined): SupabaseConfig | null {
  const base = url?.trim().replace(/\/(rest\/v1)?\/?$/, "");
  const k = key?.trim();
  // A secret key would be readable by every visitor: refuse it.
  if (!base || !k || k.startsWith("sb_secret_")) return null;
  return { url: base, key: k };
}

/** The part of the data every device shares: all of it except who is signed in here. */
export function shared(s: DbState): DbState {
  return { ...s, sessionUserId: null, sessionToken: undefined, sessionBefore: undefined, signedOutElsewhere: undefined, staySignedIn: undefined, lastSeenAt: undefined, signedOutIdle: undefined };
}

/** Without "keep me signed in", this long away ends a sign-in. */
export const IDLE_MS = 12 * 3_600_000;
/** How often the time last seen is written down while the page is open. */
export const SEEN_EVERY_MS = 60_000;

/** True when a sign-in without "keep me signed in" has been left for longer than the limit. */
export function sessionIdle(s: DbState, nowMs: number): boolean {
  if (!s.sessionUserId || s.staySignedIn || !s.lastSeenAt) return false;
  return nowMs - Date.parse(s.lastSeenAt) > IDLE_MS;
}

/** Signs this browser out for being away too long. The next screen says why. */
export function endIfIdle(s: DbState, nowMs: number): DbState {
  return sessionIdle(s, nowMs)
    ? { ...s, sessionUserId: null, sessionToken: undefined, sessionBefore: undefined, staySignedIn: undefined, lastSeenAt: undefined, signedOutIdle: true }
    : s;
}

/** Notes that the signed-in person is here now (at most once a minute). A sign-in made before this existed starts its clock now. */
export function markSeen(s: DbState, nowMs: number): DbState {
  if (!s.sessionUserId) return s;
  if (s.lastSeenAt && nowMs - Date.parse(s.lastSeenAt) < SEEN_EVERY_MS) return s;
  return { ...s, lastSeenAt: new Date(nowMs).toISOString() };
}

/** True when the account has signed in somewhere else since this browser did. */
export function sessionReplaced(s: DbState): boolean {
  const current = s.sessionUserId ? s.sessions?.[s.sessionUserId] : undefined;
  // Unchanged since before this sign-in: ours has not reached the shared data yet.
  return current !== undefined && current !== s.sessionToken && current !== s.sessionBefore;
}

/** A saved sign-in with no token was never typed in (the old sample auto sign-in): sign it out. */
export function dropLegacySession(s: DbState): DbState {
  return s.sessionUserId && !s.sessionToken ? { ...s, sessionUserId: null } : s;
}

export function createSync(config: SupabaseConfig, host: Host, fetcher: typeof fetch = (...a) => fetch(...a), onNotices: (ids: string[]) => void = () => {}, onStatus: (status: SyncStatus) => void = () => {}) {
  let known = new Set<string>(); // notices the shared data already holds
  let version: number | null = null; // shared version this device is based on
  const pending: Op[] = [];
  let running: Promise<void> | null = null;
  let warned = false;

  async function call(query: string, init: RequestInit = {}): Promise<Row[] | "conflict"> {
    const res = await fetcher(`${config.url}/rest/v1/${TABLE}${query}`, {
      ...init,
      cache: "no-store",
      headers: { apikey: config.key, "Content-Type": "application/json", Prefer: "return=representation" },
    });
    if (res.status === 409) return "conflict";
    if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${await res.text()}`);
    return (await res.json()) as Row[];
  }

  /** Take the newer shared data and redo this device's unsent changes on it. */
  function adopt(data: DbState) {
    const { sessionUserId: me, sessionToken, sessionBefore, signedOutElsewhere, staySignedIn, lastSeenAt, signedOutIdle } = host.get();
    const base = { ...data, sessionUserId: data.users.some((u) => u.id === me) ? me : null, sessionToken, sessionBefore, signedOutElsewhere, staySignedIn, lastSeenAt, signedOutIdle };
    let next = reconcile(base);
    // Time moved something on (an expiry, a reminder): save it too, so it does not wait for someone to act.
    if (next !== base && !pending.includes(reconcile)) pending.push(reconcile);
    const reasons: string[] = [];
    for (let i = 0; i < pending.length; ) {
      try {
        next = pending[i](next);
        i += 1;
      } catch (e) {
        pending.splice(i, 1); // no longer allowed, for example the last seat is gone
        reasons.push(dropReason(e));
      }
    }
    // A sign-in made here that a reload kept from being sent: claim it again, once.
    const id = next.sessionUserId;
    if (id && sessionToken && !pending.length && next.sessions?.[id] !== sessionToken && next.sessions?.[id] === sessionBefore) {
      const claim = (s: DbState) => (s.sessions?.[id] === sessionBefore ? { ...s, sessions: { ...s.sessions, [id]: sessionToken } } : s);
      pending.push(claim);
      next = claim(next);
    }
    // Checked after the replay, so a sign-in made here and not yet sent counts as the newest.
    const replaced = sessionReplaced(next);
    if (replaced) next = { ...next, sessionUserId: null, sessionToken: undefined, signedOutElsewhere: true };
    host.set(next);
    // After the newer data is shown, so the notice sits next to what the user now sees.
    for (const r of reasons) host.dropped?.(r);
    if (reasons.length) onStatus("dropped");
  }

  async function step() {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const head = await call(`?id=eq.${ROW}&select=version`);
      if (head === "conflict") return;

      if (!head.length) {
        const sent = pending.length;
        const made = await call("?select=version", {
          method: "POST",
          body: JSON.stringify({ id: ROW, data: shared(host.get()), version: 1 }),
        });
        if (made === "conflict") continue;
        version = 1;
        known = new Set(host.get().notifications.map((n) => n.id));
        pending.splice(0, sent);
      } else if (head[0].version !== version) {
        const full = await call(`?id=eq.${ROW}&select=data,version`);
        if (full === "conflict" || !full.length) return;
        const data = migrate(full[0].data);
        if (!data) throw new Error("The shared data cannot be read by this version of the app.");
        known = new Set(data.notifications.map((n) => n.id));
        adopt(data);
        version = full[0].version;
      }

      if (!pending.length || version === null) return;

      const sent = pending.length;
      const data = shared(host.get());
      const saved = await call(`?id=eq.${ROW}&version=eq.${version}&select=version`, {
        method: "PATCH",
        body: JSON.stringify({ data, version: version + 1 }),
      });
      if (saved !== "conflict" && saved.length) {
        version += 1;
        // Only the device whose save added a notice reports it, so each is emailed once.
        const added = data.notifications.map((n) => n.id).filter((id) => !known.has(id));
        known = new Set(data.notifications.map((n) => n.id));
        if (added.length) onNotices(added);
        pending.splice(0, sent);
        if (!pending.length) return;
      }
      // Otherwise someone else saved first: the next round takes their data and redoes ours.
    }
  }

  /** Changes not yet saved to the shared data. */
  const unsent = () => pending.length;

  /** Pull and push. A call made while one is running waits for it, then runs again. */
  async function run(): Promise<void> {
    while (running) await running;
    running = step()
      .then(() => {
        warned = false;
        onStatus("ok");
      })
      .catch((e: unknown) => {
        if (!warned) console.warn("Lakbay could not reach the shared database; changes stay on this device for now.", e);
        warned = true;
        if (pending.length) onStatus("offline");
      })
      .finally(() => {
        running = null;
      });
    await running;
  }

  return {
    run,
    unsent,
    queue(op: Op) {
      pending.push(op);
    },
  };
}
