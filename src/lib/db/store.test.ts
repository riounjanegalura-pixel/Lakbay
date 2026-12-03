import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const KEY = "tripmate.db.v1";
const BACKUP_KEY = "lakbay.db.backup";

// The store's subscribe is reached through useDb -> useSyncExternalStore; capture it here.
let capturedSubscribe: ((l: () => void) => () => void) | null = null;
let capturedSnapshot: (() => DbState) | null = null;
vi.mock("react", () => ({
  useSyncExternalStore: (sub: (l: () => void) => () => void, snap: () => DbState) => {
    capturedSubscribe = sub;
    capturedSnapshot = snap;
    return null;
  },
}));

type Handler = (e: { key: string | null; newValue: string | null }) => void;

let items: Map<string, string>;
let handlers: Handler[];
let addSpy: ReturnType<typeof vi.fn>;
let removeSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetModules();
  capturedSubscribe = null;
  capturedSnapshot = null;
  items = new Map();
  handlers = [];
  addSpy = vi.fn((type: string, h: Handler) => {
    if (type === "storage") handlers.push(h);
  });
  removeSpy = vi.fn((type: string, h: Handler) => {
    if (type === "storage") handlers = handlers.filter((x) => x !== h);
  });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => (items.has(k) ? items.get(k)! : null),
    setItem: (k: string, v: string) => void items.set(k, String(v)),
    removeItem: (k: string) => void items.delete(k),
  });
  vi.stubGlobal("window", { addEventListener: addSpy, removeEventListener: removeSpy });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function loadStore() {
  return import("./store");
}

/** RuleError from the same fresh module graph as the store (vi.resetModules gives each test its own). */
async function ruleError() {
  return (await import("./types")).RuleError;
}

/** A well-shaped state whose first booking has an expired hold but no timeline: reconcile throws on it. */
function brokenState(): DbState {
  const s = createSeed();
  const b = s.bookings[0] as unknown as Record<string, unknown>;
  b.status = "pending";
  b.holdExpiresAt = "2000-01-01T00:00:00.000Z";
  b.holdReason = "organizer_reply";
  delete b.dateChange;
  delete b.timeline;
  return s;
}

describe("store storage listener", () => {
  it("adds one window listener for many subscribers and notifies each subscriber once per event", async () => {
    const store = await loadStore();
    store.useDb();
    const subscribe = capturedSubscribe!;
    const a = vi.fn();
    const b = vi.fn();
    const c = vi.fn();
    const unA = subscribe(a);
    const unB = subscribe(b);
    const unC = subscribe(c);

    expect(addSpy.mock.calls.filter(([t]) => t === "storage")).toHaveLength(1);

    const next = createSeed();
    next.seq += 1;
    handlers.forEach((h) => h({ key: KEY, newValue: JSON.stringify(next) }));

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(c).toHaveBeenCalledTimes(1);

    unA();
    unB();
    expect(removeSpy).not.toHaveBeenCalled();
    unC();
    expect(removeSpy.mock.calls.filter(([t]) => t === "storage")).toHaveLength(1);
    expect(handlers).toHaveLength(0);

    // A new first subscriber attaches the listener again.
    const unD = subscribe(vi.fn());
    expect(handlers).toHaveLength(1);
    unD();
  });

  it("ignores a storage event for another key", async () => {
    const store = await loadStore();
    store.useDb();
    store.tick(); // load and save the seed
    const before = items.get(KEY)!;
    const seq = capturedSnapshot!().seq;
    const a = vi.fn();
    const un = capturedSubscribe!(a);

    const other = createSeed();
    other.seq += 99;
    handlers.forEach((h) => h({ key: "tripmate.compare.v1", newValue: JSON.stringify(other) }));
    handlers.forEach((h) => h({ key: null, newValue: null }));

    expect(a).not.toHaveBeenCalled();
    expect(items.get(KEY)).toBe(before);
    // The in-memory state is still this tab's, not the other key's value.
    expect(capturedSnapshot!().seq).toBe(seq);
    un();
  });

  it("calling the same unsubscribe twice keeps the shared listener while others remain", async () => {
    const store = await loadStore();
    store.useDb();
    const subscribe = capturedSubscribe!;
    const a = vi.fn();
    const b = vi.fn();
    const unA = subscribe(a);
    const unB = subscribe(b);

    unA();
    unA();
    expect(removeSpy).not.toHaveBeenCalled();
    expect(handlers).toHaveLength(1);

    const next = createSeed();
    next.seq += 1;
    handlers.forEach((h) => h({ key: KEY, newValue: JSON.stringify(next) }));
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();

    unB();
    expect(handlers).toHaveLength(0);
  });
});

describe("store recovery", () => {
  it("commit falls back to a fresh seed when another tab saved data that reconcile cannot handle", async () => {
    const store = await loadStore();
    store.tick(); // load the normal seed
    const broken = JSON.stringify(brokenState());
    items.set(KEY, broken);

    const action = vi.fn((s: DbState) => ({ state: s, result: s.bookings.length }));

    // The user's action is not run on the fresh sample data: it is refused with a message to show.
    expect(() => store.commit(action)).toThrow(await ruleError());
    expect(() => store.commit(action)).not.toThrow(); // the reset data is usable for the next try
    expect(action).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(items.get(KEY)!) as DbState;
    expect(saved.bookings.every((b) => Array.isArray(b.timeline))).toBe(true);
    expect(items.get(BACKUP_KEY)).toBe(broken);
  });

  it("the refusal after a reset says the data was reset and to try again", async () => {
    const store = await loadStore();
    store.tick();
    items.set(KEY, JSON.stringify(brokenState()));
    expect(() => store.commit((s) => ({ state: s, result: null }))).toThrow(/reset to the sample data\. Try again\./);
  });

  it("notifies subscribers after a reset in commit, before refusing the action", async () => {
    const store = await loadStore();
    store.useDb();
    store.tick();
    const listener = vi.fn();
    const un = capturedSubscribe!(listener);
    items.set(KEY, JSON.stringify(brokenState()));

    let calls = -1;
    expect(() =>
      store.commit((s) => {
        calls = listener.mock.calls.length;
        return { state: s, result: null };
      }),
    ).toThrow(await ruleError());
    expect(calls).toBe(-1); // the action never ran
    // Once for the other tab's data it picked up, once for the reset.
    expect(listener).toHaveBeenCalledTimes(2);
    un();
  });

  it("load backs up unreadable saved text before overwriting it with a seed", async () => {
    items.set(KEY, "{not json");
    const store = await loadStore();
    store.tick();

    expect(items.get(BACKUP_KEY)).toBe("{not json");
    expect(JSON.parse(items.get(KEY)!).version).toBe(createSeed().version);
  });

  it("load backs up well-shaped data that reconcile throws on", async () => {
    const broken = JSON.stringify(brokenState());
    items.set(KEY, broken);
    const store = await loadStore();
    store.tick();

    expect(items.get(BACKUP_KEY)).toBe(broken);
    expect(items.get(KEY)).not.toBe(broken);
  });

  it("writes no backup when nothing was saved", async () => {
    const store = await loadStore();
    store.tick();

    expect(items.has(BACKUP_KEY)).toBe(false);
    expect(items.has(KEY)).toBe(true);
  });
});
