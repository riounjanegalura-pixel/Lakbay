import { describe, expect, it, vi } from "vitest";
import { createSeed } from "./seed";
import { createSync, supabaseConfig } from "./sync";
import type { DbState } from "./types";

type Row = { data: DbState; version: number };

/** The three REST calls the sync makes, over one in-memory row. */
function fakeServer() {
  const server = {
    row: null as Row | null,
    down: false,
    fetch: (async (input: string, init: RequestInit = {}) => {
      if (server.down) throw new Error("offline");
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
        return json([{ version: body.version }]);
      }
      return json(server.row ? [structuredClone(server.row)] : []);
    }) as unknown as typeof fetch,
  };
  return server;
}

function device(server: ReturnType<typeof fakeServer>, session: string | null = null) {
  let state: DbState = { ...createSeed(), sessionUserId: session };
  const sync = createSync(
    { url: "https://example.supabase.co", key: "sb_publishable_x" },
    { get: () => state, set: (s) => void (state = s) },
    server.fetch,
  );
  const act = (op: (s: DbState) => DbState) => {
    state = op(state);
    sync.queue(op);
  };
  return { sync, act, get: () => state };
}

const say = (text: string) => (s: DbState): DbState => ({
  ...s,
  seq: s.seq + 1,
  messages: [...s.messages, { id: `m_${s.seq + 1}`, channel: "c", authorId: "u", text, createdAt: s.seededAt }],
});
const texts = (s: DbState) => s.messages.filter((m) => m.channel === "c").map((m) => m.text);

describe("createSync", () => {
  it("creates the shared row from the first device, without its signed-in user", async () => {
    const server = fakeServer();
    const a = device(server, createSeed().users[0].id);
    await a.sync.run();
    expect(server.row?.version).toBe(1);
    expect(server.row?.data.sessionUserId).toBeNull();
  });

  it("shows one device's change on another and keeps each signed-in user", async () => {
    const server = fakeServer();
    const [first, second] = createSeed().users;
    const a = device(server, first.id);
    const b = device(server, second.id);
    await a.sync.run();
    await b.sync.run();
    a.act(say("hello"));
    await a.sync.run();
    await b.sync.run();
    expect(texts(b.get())).toEqual(["hello"]);
    expect(b.get().sessionUserId).toBe(second.id);
    expect(a.get().sessionUserId).toBe(first.id);
  });

  it("redoes a change on newer data instead of overwriting it", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    await a.sync.run();
    await b.sync.run();
    a.act(say("from a"));
    b.act(say("from b"));
    await a.sync.run();
    await b.sync.run();
    expect(texts(server.row!.data)).toEqual(["from a", "from b"]);
    expect(new Set(server.row!.data.messages.map((m) => m.id)).size).toBe(server.row!.data.messages.length);
  });

  it("drops a change that the newer data refuses", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    await a.sync.run();
    await b.sync.run();
    a.act(say("only one"));
    b.act((s) => {
      if (texts(s).length) throw new Error("full");
      return say("late")(s);
    });
    await a.sync.run();
    await b.sync.run();
    expect(texts(server.row!.data)).toEqual(["only one"]);
    expect(texts(b.get())).toEqual(["only one"]);
  });

  it("keeps a change made while offline and sends it later", async () => {
    const server = fakeServer();
    const a = device(server);
    await a.sync.run();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    server.down = true;
    a.act(say("queued"));
    await a.sync.run();
    server.down = false;
    await a.sync.run();
    expect(texts(server.row!.data)).toEqual(["queued"]);
    warn.mockRestore();
  });

  it("leaves unreadable shared data alone", async () => {
    const server = fakeServer();
    server.row = { data: { version: 999 } as unknown as DbState, version: 5 };
    const a = device(server);
    a.act(say("x"));
    await a.sync.run();
    expect(server.row.version).toBe(5);
    expect(texts(a.get())).toEqual(["x"]);
  });
});

describe("supabaseConfig", () => {
  it("needs both values and refuses a secret key", () => {
    expect(supabaseConfig(undefined, "k")).toBeNull();
    expect(supabaseConfig("https://a.supabase.co", undefined)).toBeNull();
    expect(supabaseConfig("https://a.supabase.co", "sb_secret_abc")).toBeNull();
    expect(supabaseConfig(" https://a.supabase.co/ ", "sb_publishable_abc")).toEqual({
      url: "https://a.supabase.co",
      key: "sb_publishable_abc",
    });
    expect(supabaseConfig("https://a.supabase.co/rest/v1/", "k")?.url).toBe("https://a.supabase.co");
  });

  it("reports a new notice once, from the device that saved it", async () => {
    const server = fakeServer();
    const heard: string[][] = [];
    const make = () => {
      let state: DbState = createSeed();
      const sync = createSync({ url: "https://example.supabase.co", key: "sb_publishable_x" }, { get: () => state, set: (s) => void (state = s) }, server.fetch, (ids) => heard.push(ids));
      return { sync, act: (op: (s: DbState) => DbState) => ((state = op(state)), sync.queue(op)) };
    };
    const a = make();
    const b = make();
    await a.sync.run();
    await b.sync.run();
    a.act((s) => ({ ...s, notifications: [{ id: "n_new", userId: "u_ben", title: "Refund sent", body: "x", href: "/", createdAt: s.seededAt, read: false }, ...s.notifications] }));
    await a.sync.run();
    await b.sync.run();
    b.act(say("later"));
    await b.sync.run();
    expect(heard).toEqual([["n_new"]]);
  });
});

describe("sync tells the truth", () => {
  const config = { url: "https://example.supabase.co", key: "sb_publishable_x" };
  function watched(server: ReturnType<typeof fakeServer>) {
    let state: DbState = createSeed();
    const seen: string[] = [];
    const sync = createSync(config, { get: () => state, set: (s) => void (state = s) }, server.fetch, undefined, (st) => seen.push(st));
    return { sync, seen, get: () => state, act: (op: (s: DbState) => DbState) => ((state = op(state)), sync.queue(op)) };
  }

  it("says when a change was refused by newer data", async () => {
    const server = fakeServer();
    const a = watched(server);
    await a.sync.run();
    const other = device(server);
    await other.sync.run();
    other.act(say("first"));
    await other.sync.run();
    let first = true;
    a.act((s) => {
      if (!first) throw new Error("gone");
      first = false;
      return say("mine")(s);
    });
    await a.sync.run();
    expect(a.seen).toContain("dropped");
  });

  it("says when changes are waiting because the server cannot be reached", async () => {
    const server = fakeServer();
    const a = watched(server);
    await a.sync.run();
    server.down = true;
    a.act(say("later"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await a.sync.run();
    expect(a.seen.at(-1)).toBe("offline");
    server.down = false;
    await a.sync.run();
    expect(a.seen.at(-1)).toBe("ok");
  });

  it("saves what the clock changed without waiting for someone to act", async () => {
    const server = fakeServer();
    const seed = createSeed();
    const booking = seed.bookings.find((b) => b.status === "pending")!;
    booking.holdExpiresAt = "2000-01-01T00:00:00Z";
    delete booking.dateChange;
    server.row = { data: seed, version: 1 };
    const a = device(server);
    await a.sync.run();
    expect(server.row.data.bookings.find((b) => b.id === booking.id)!.status).toBe("expired");
  });
});
