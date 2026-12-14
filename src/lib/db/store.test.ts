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
  b.status = "awaiting_payment";
  b.holdExpiresAt = "2000-01-01T00:00:00.000Z";
  b.holdReason = "receipt_upload";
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

describe("store ids", () => {
  const say = (actions: typeof import("./actions"), text: string) => (s: DbState) =>
    actions.sendMessage(s, { channel: "dm:pk_siargao:u_ana", authorId: "u_ana", text });
  const last = (s: DbState) => s.messages[s.messages.length - 1].id;

  it("a committed action gets ids no other commit can make; calls outside commit use the count and a random tail", async () => {
    const store = await loadStore();
    const actions = await import("./actions");
    const first = store.commit((s) => {
      const next = say(actions, "one")(s);
      return { state: next, result: last(next) };
    });
    const second = store.commit((s) => {
      const next = say(actions, "two")(s);
      return { state: next, result: last(next) };
    });
    expect(first).not.toBe(second);
    expect(first).not.toMatch(/^m_\d+$/);

    const seed = createSeed();
    expect(last(say(actions, "three")(seed))).toMatch(new RegExp(`^m_${seed.seq + 1}_[a-z0-9]+$`));
  });

  it("a refused action leaves no salt behind", async () => {
    const store = await loadStore();
    const actions = await import("./actions");
    const RuleError = await ruleError();
    expect(() =>
      store.commit((s) => {
        say(actions, "made, then refused")(s);
        throw new RuleError("No.");
      }),
    ).toThrow(RuleError);
    const seed = createSeed();
    expect(last(say(actions, "after")(seed))).toMatch(new RegExp(`^m_${seed.seq + 1}_[a-z0-9]+$`));
  });
});

describe("store sync notices", () => {
  type Notice = { id: number; reason: string };

  it("keeps every dropped change, tells subscribers, and dismisses one at a time", async () => {
    const store = await loadStore();
    store.useSyncNotices();
    const read = capturedSnapshot as unknown as () => Notice[];
    expect(read()).toEqual([]);
    const listener = vi.fn();
    const un = capturedSubscribe!(listener);

    store.reportDropped("The last seat was just taken.");
    store.reportDropped("This trip is no longer open.");
    expect(read().map((n) => n.reason)).toEqual(["The last seat was just taken.", "This trip is no longer open."]);
    expect(listener).toHaveBeenCalledTimes(2);
    const same = read();
    expect(read()).toBe(same); // a stable snapshot between changes

    store.dismissNotice(read()[0].id);
    expect(read().map((n) => n.reason)).toEqual(["This trip is no longer open."]);
    expect(listener).toHaveBeenCalledTimes(3);
    un();
  });

  it("gives two notices with the same reason their own ids", async () => {
    const store = await loadStore();
    store.useSyncNotices();
    const read = capturedSnapshot as unknown as () => Notice[];
    store.reportDropped("Same.");
    store.reportDropped("Same.");
    const [a, b] = read();
    expect(a.id).not.toBe(b.id);
    store.dismissNotice(a.id);
    expect(read()).toEqual([b]);
  });

  it("never saves the notices", async () => {
    const store = await loadStore();
    store.tick();
    store.reportDropped("Not saved anywhere.");
    expect([...items.values()].some((v) => v.includes("Not saved anywhere."))).toBe(false);
  });
});

describe("store sharing through Supabase", () => {
  type Row = { data: DbState; version: number };

  /** One shared row behind the REST calls the sync makes. */
  function fakeServer() {
    const server = {
      row: null as Row | null,
      losePatchReply: false,
      fetch: async (input: string, init: RequestInit = {}) => {
        const url = new URL(input);
        const method = init.method ?? "GET";
        const body = init.body ? JSON.parse(String(init.body)) : null;
        const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
        if (method === "POST") {
          if (server.row) return json({}, 409);
          server.row = { data: body.data, version: body.version };
          return json([{ version: body.version }], 201);
        }
        if (method === "PATCH") {
          const expected = Number(url.searchParams.get("version")?.replace("eq.", ""));
          if (!server.row || server.row.version !== expected) return json([]);
          server.row = { data: body.data, version: body.version };
          if (server.losePatchReply) {
            server.losePatchReply = false;
            throw new Error("connection lost after the save");
          }
          return json([{ version: body.version }]);
        }
        return json(server.row ? [structuredClone(server.row)] : []);
      },
    };
    return server;
  }

  /** Let the sync the store started in the background finish. */
  const settle = async () => {
    for (let i = 0; i < 50; i += 1) await new Promise((r) => setTimeout(r, 0));
  };

  async function sharedStore() {
    const server = fakeServer();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    vi.stubGlobal("fetch", server.fetch);
    const store = await loadStore();
    const actions = await import("./actions");
    const { slotsLeft } = await import("./rules");
    const say = (text: string) =>
      store.commit((s) => {
        const next = actions.sendMessage(s, { channel: "dm:pk_siargao:u_ana", authorId: "u_ana", text });
        return { state: next, result: next.messages.at(-1)!.id };
      });
    const book = () =>
      store.commit((s) => {
        const pkg = s.packages.find((p) => p.status === "published" && p.content.startDate > s.seededAt.slice(0, 10) && slotsLeft(p, s.bookings, s.payments) > 2)!;
        const r = actions.requestBooking(s, {
          packageId: pkg.id,
          travelerId: "u_ben",
          travelerNames: ["Ben Lim"],
          travelerBirthdates: ["1995-04-12"],
          plan: "full",
          acknowledgedCloseTrips: true,
        });
        return { state: r.state, result: r.bookingId };
      });
    say("first"); // creates the shared row
    await settle();
    expect(server.row?.version).toBe(1);
    return { store, server, say, book };
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("the change commit sends is redone on newer data with the same ids", async () => {
    const { store, server, book } = await sharedStore();
    // Another device saves first, so this device's booking must be redone on its data.
    const other = structuredClone(server.row!.data);
    other.messages.push({ id: "m_other", channel: "c", authorId: "u", text: "other device", createdAt: other.seededAt });
    server.row = { data: other, version: 2 };
    const id = book();
    await settle();
    const saved = server.row!.data;
    expect(saved.messages.some((m) => m.id === "m_other")).toBe(true);
    expect(saved.bookings.filter((b) => b.id === id)).toHaveLength(1);
    store.useDb();
    expect(capturedSnapshot!().bookings.filter((b) => b.id === id)).toHaveLength(1);
  });

  it("the change commit sends does nothing when the data already holds it", async () => {
    const { store, server, say, book } = await sharedStore();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    server.losePatchReply = true;
    const id = book();
    await settle(); // saved, but the reply was lost: the booking is still waiting to be sent
    say("next"); // the next sync takes the newer data and redoes the booking on it
    await settle();
    warn.mockRestore();
    expect(server.row!.data.bookings.filter((b) => b.id === id)).toHaveLength(1);
    expect(server.row!.data.messages.map((m) => m.text)).toContain("next");
    store.useSyncNotices();
    expect((capturedSnapshot as unknown as () => unknown[])()).toEqual([]);
  });

  it("a reset still replaces the shared data, and clears the not-saved notices", async () => {
    const { store, server, book } = await sharedStore();
    book();
    await settle();
    store.reportDropped("Old notice.");
    store.resetDb();
    await settle();
    const fresh = createSeed();
    expect(server.row!.data.bookings.map((b) => b.id)).toEqual(fresh.bookings.map((b) => b.id));
    expect(server.row!.data.messages).toHaveLength(fresh.messages.length);
    store.useSyncNotices();
    expect((capturedSnapshot as unknown as () => unknown[])()).toEqual([]);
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
