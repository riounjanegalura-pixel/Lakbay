import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DbState } from "./types";

const KEY = "tripmate.db.v1";
const SNAP_KEY = "lakbay.demo.snapshot";
const DAY = 86_400_000;

type Info = { at: string; changes: number } | null;

// Hooks are reached through useSyncExternalStore; keep the last getSnapshot it was given.
let capturedSnapshot: (() => unknown) | null = null;
vi.mock("react", () => ({
  useSyncExternalStore: (_sub: unknown, snap: () => unknown) => {
    capturedSnapshot = snap;
    return null;
  },
}));

let items: Map<string, string>;

beforeEach(() => {
  vi.resetModules();
  capturedSnapshot = null;
  items = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (items.has(k) ? items.get(k)! : null),
    setItem: (k: string, v: string) => void items.set(k, String(v)),
    removeItem: (k: string) => void items.delete(k),
  });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  const store = await import("./store");
  const { repo } = await import("./repo");
  const actions = await import("./actions");
  const db = (): DbState => {
    store.useDb();
    return (capturedSnapshot as () => DbState)();
  };
  const snap = (): Info => {
    store.useDemoSnapshot();
    return (capturedSnapshot as () => Info)();
  };
  const say = (text: string) =>
    store.commit((s) => ({ state: actions.sendMessage(s, { channel: "dm:pk_siargao:u_ana", authorId: "u_ana", text }), result: undefined }));
  return { store, repo, db, snap, say };
}

const withoutSession = (s: DbState) => ({ ...s, sessionUserId: null });

/** An unpaid booking whose 24 hours to pay lapse within a week. */
function heldBooking(s: DbState) {
  const now = Date.now() + s.demoOffsetMs;
  return s.bookings.find((b) => b.status === "awaiting_payment" && b.holdExpiresAt && new Date(b.holdExpiresAt).getTime() - now < 7 * DAY)!;
}

describe("demo snapshot and revert", () => {
  it("advancing 7 days expires a hold, and revert brings the data back exactly", async () => {
    const { store, repo, db } = await load();
    store.tick();
    const before = structuredClone(db());
    const held = heldBooking(before);
    expect(held).toBeTruthy();

    repo.advanceDemoClock(7 * DAY);
    const shifted = db();
    expect(shifted.demoOffsetMs).toBe(7 * DAY);
    expect(shifted.bookings.find((b) => b.id === held.id)!.status).not.toBe("awaiting_payment");

    repo.revertDemo();
    const after = db();
    expect(after.demoOffsetMs).toBe(0);
    expect(after.bookings.find((b) => b.id === held.id)).toEqual(held);
    expect(withoutSession(after)).toEqual(withoutSession(before));
    expect(withoutSession(JSON.parse(items.get(KEY)!) as DbState)).toEqual(withoutSession(before));
  });

  it("a second advance keeps the first snapshot", async () => {
    const { store, repo, db, snap } = await load();
    store.tick();
    const before = structuredClone(db());
    repo.advanceDemoClock(DAY);
    const first = snap();
    expect(first).not.toBeNull();
    const firstRaw = items.get(SNAP_KEY);
    repo.advanceDemoClock(7 * DAY);
    expect(items.get(SNAP_KEY)).toBe(firstRaw);
    expect(snap()).toEqual(first);
    repo.revertDemo();
    expect(withoutSession(db())).toEqual(withoutSession(before));
  });

  it("counts the changes made since the snapshot, not the clock jumps", async () => {
    const { repo, snap, say } = await load();
    repo.advanceDemoClock(DAY);
    expect(snap()?.changes).toBe(0);
    say("made while shifted");
    expect(snap()?.changes).toBe(1);
    repo.advanceDemoClock(DAY);
    say("another");
    expect(snap()?.changes).toBe(2);
  });

  it("revert without a snapshot resets only the clock and keeps the data", async () => {
    const { store, repo, db, snap, say } = await load();
    store.tick();
    repo.advanceDemoClock(DAY);
    say("kept");
    items.delete(SNAP_KEY); // synced offset, older offset, or a failed save
    store.clearDemoSnapshot();
    const dataBefore = db().messages.length;
    expect(repo.revertDemo()).toBe(false);
    expect(db().demoOffsetMs).toBe(0);
    expect(db().messages.length).toBe(dataBefore);
    expect(snap()).toBeNull();
  });

  it("a jump from real time takes a fresh snapshot, not the stale one", async () => {
    const { store, repo, db, say } = await load();
    store.tick();
    repo.advanceDemoClock(DAY); // snapshot S
    repo.resetDemoClock(); // offset back to 0 by another path
    say("work between");
    store.tick();
    const beforeSecond = structuredClone(db());
    repo.advanceDemoClock(DAY);
    expect(repo.revertDemo()).toBe(true);
    expect(withoutSession(db())).toEqual(withoutSession(beforeSecond));
  });

  it("the snapshot survives re-reading storage (another tab or a reload)", async () => {
    const first = await load();
    first.store.tick();
    const before = structuredClone(first.db());
    first.repo.advanceDemoClock(7 * DAY);
    first.say("while shifted");
    const info = first.snap();

    vi.resetModules();
    const second = await load();
    expect(second.snap()).toEqual(info);
    second.repo.revertDemo();
    expect(withoutSession(second.db())).toEqual(withoutSession(before));
    expect(second.snap()).toBeNull();
    expect(items.has(SNAP_KEY)).toBe(false);
  });

  it("reset clears the snapshot", async () => {
    const { store, repo, snap } = await load();
    repo.advanceDemoClock(DAY);
    expect(snap()).not.toBeNull();
    store.resetDb();
    expect(snap()).toBeNull();
    expect(items.has(SNAP_KEY)).toBe(false);
  });

  it("revert keeps the signed-in user when that user is still in the restored data", async () => {
    const { store, repo, db } = await load();
    store.commit((s) => ({ state: { ...s, sessionUserId: "u_ana" }, result: undefined }));
    repo.advanceDemoClock(DAY);
    repo.revertDemo();
    expect(db().sessionUserId).toBe("u_ana");
  });

  it("revert signs out a user the restored data does not have", async () => {
    const { store, repo, db } = await load();
    repo.advanceDemoClock(DAY);
    store.commit((s) => ({
      state: { ...s, users: [...s.users, { ...s.users[0], id: "u_new", email: "new@example.com" }], sessionUserId: "u_new" },
      result: undefined,
    }));
    repo.revertDemo();
    expect(db().sessionUserId).toBeNull();
    expect(db().users.some((u) => u.id === "u_new")).toBe(false);
  });

  it("ignores unreadable snapshot text", async () => {
    items.set(SNAP_KEY, "{not json");
    const { store, repo, db, snap } = await load();
    store.tick();
    const before = db();
    expect(snap()).toBeNull();
    repo.revertDemo();
    expect(db()).toEqual(before);
    // A new advance replaces the unreadable text with a real snapshot.
    repo.advanceDemoClock(DAY);
    expect(snap()?.changes).toBe(0);
  });

  it("with sharing set up, revert replaces the shared data with the restored data", async () => {
    type Row = { data: DbState; version: number };
    let row: Row | null = null;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : null;
      const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
      if (input.includes("/api/mail")) return json({});
      if (method === "POST") {
        row = { data: body.data, version: body.version };
        return json([{ version: body.version }], 201);
      }
      if (method === "PATCH") {
        const expected = Number(new URL(input).searchParams.get("version")?.replace("eq.", ""));
        if (!row || row.version !== expected) return json([]);
        row = { data: body.data, version: body.version };
        return json([{ version: body.version }]);
      }
      return json(row ? [structuredClone(row)] : []);
    });
    const settle = async () => {
      for (let i = 0; i < 50; i += 1) await new Promise((r) => setTimeout(r, 0));
    };
    try {
      const { store, repo, db, say } = await load();
      store.commit((s) => ({ state: { ...s, sessionUserId: "u_ana" }, result: undefined }));
      say("before the jump"); // creates the shared row
      await settle();
      const before = structuredClone(db());
      const held = heldBooking(before);
      repo.advanceDemoClock(7 * DAY);
      await settle();
      expect(row!.data.demoOffsetMs).toBe(7 * DAY);
      expect(row!.data.bookings.find((b) => b.id === held.id)!.status).not.toBe("awaiting_payment");

      repo.revertDemo();
      await settle();
      const saved = (row as Row | null)!.data;
      expect(saved.demoOffsetMs).toBe(0);
      expect(saved.bookings.find((b) => b.id === held.id)).toEqual(held);
      expect(saved.sessionUserId).toBeNull();
      expect(db().sessionUserId).toBe("u_ana");
      expect(db().bookings).toEqual(before.bookings);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the snapshot reachable when saving its change count fails", async () => {
    const { store, repo, db, snap, say } = await load();
    store.tick();
    const before = structuredClone(db());
    repo.advanceDemoClock(7 * DAY);
    expect(snap()).not.toBeNull();
    const realSet = localStorage.setItem;
    vi.stubGlobal("localStorage", {
      getItem: localStorage.getItem,
      removeItem: localStorage.removeItem,
      setItem: (k: string, v: string) => {
        if (k === SNAP_KEY) throw new Error("QuotaExceededError");
        realSet(k, v);
      },
    });
    say("while shifted, count not saved");
    expect(snap()).not.toBeNull();
    repo.revertDemo();
    expect(withoutSession(db())).toEqual(withoutSession(before));
    expect(snap()).toBeNull();
  });

  it("ignores a snapshot whose data cannot be read by this version", async () => {
    items.set(SNAP_KEY, JSON.stringify({ at: "2026-01-01T00:00:00.000Z", state: { version: 999 }, changes: 3 }));
    const { store, repo, db, snap } = await load();
    store.tick();
    const before = db();
    expect(snap()).toBeNull();
    repo.revertDemo();
    expect(db()).toEqual(before);
  });
});
