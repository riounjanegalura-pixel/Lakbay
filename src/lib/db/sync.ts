/**
 * Optional sharing of the whole demo database through one Supabase row (see supabase/README.md).
 * Without the two NEXT_PUBLIC_SUPABASE_* values the app never touches the network.
 * This is demo-level: no login, and anyone with the public key can read and change the row.
 */
import { reconcile } from "./actions";
import { migrate } from "./migrate";
import type { DbState } from "./types";

export type SupabaseConfig = { url: string; key: string };
/** A change made on this device, replayable on newer data. Throws when the newer data refuses it. */
export type Op = (s: DbState) => DbState;
export type Host = { get: () => DbState; set: (s: DbState) => void };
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
  return { ...s, sessionUserId: null };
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
    const me = host.get().sessionUserId;
    const base = { ...data, sessionUserId: data.users.some((u) => u.id === me) ? me : null };
    let next = reconcile(base);
    // Time moved something on (an expiry, a reminder): save it too, so it does not wait for someone to act.
    if (next !== base && !pending.includes(reconcile)) pending.push(reconcile);
    let dropped = false;
    for (let i = 0; i < pending.length; ) {
      try {
        next = pending[i](next);
        i += 1;
      } catch {
        pending.splice(i, 1); // no longer allowed, for example the last seat is gone
        dropped = true;
      }
    }
    host.set(next);
    if (dropped) onStatus("dropped");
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
    queue(op: Op) {
      pending.push(op);
    },
  };
}
