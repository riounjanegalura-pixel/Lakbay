import { describe, expect, it, vi } from "vitest";
import { requestBooking, sendMessage, signIn, stableIds, submitReceipt } from "./actions";
import { migrate } from "./migrate";
import { liveBookingOnTrip, slotsLeft } from "./rules";
import { createSeed } from "./seed";
import { APPLIED_OPS_CAP, createSync, markApplied, once, supabaseConfig } from "./sync";
import { RuleError, type DbState } from "./types";

type Row = { data: DbState; version: number };

/** The three REST calls the sync makes, over one in-memory row. */
function fakeServer() {
  const server = {
    row: null as Row | null,
    down: false,
    /** Save the next PATCH, then lose its reply, as a dropped connection would. */
    losePatchReply: false,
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
        if (server.losePatchReply) {
          server.losePatchReply = false;
          throw new Error("connection lost after the save");
        }
        return json([{ version: body.version }]);
      }
      return json(server.row ? [structuredClone(server.row)] : []);
    }) as unknown as typeof fetch,
  };
  return server;
}

function device(server: ReturnType<typeof fakeServer>, session: string | null = null) {
  let state: DbState = { ...createSeed(), sessionUserId: session };
  const dropped: string[] = [];
  const sync = createSync(
    { url: "https://example.supabase.co", key: "sb_publishable_x" },
    { get: () => state, set: (s) => void (state = s), dropped: (reason) => void dropped.push(reason) },
    server.fetch,
  );
  const act = (op: (s: DbState) => DbState) => {
    state = op(state);
    sync.queue(op);
  };
  /**
   * What store.commit does: one id salt per action, kept for every replay on newer data, and
   * recorded in the data as the change's id so a replay on data that holds it is skipped.
   */
  const commit = <T>(fn: (s: DbState) => { state: DbState; result: T }): T => {
    const run = stableIds(fn);
    const { state: next, result } = run(state);
    state = markApplied(next, run.salt);
    sync.queue(once(run.salt, (s) => run(s).state));
    return result;
  };
  /** Another tab of the same browser saved: this tab now holds its data (localStorage is shared). */
  const load = (s: DbState) => void (state = { ...structuredClone(s), sessionUserId: state.sessionUserId });
  const restore = (s: DbState) => void (state = structuredClone(s));
  return { sync, act, commit, dropped, load, restore, get: () => state };
}

/** Ben asks for one seat on the first trip that still takes requests. */
const book = (s: DbState, travelerId = "u_ben") => {
  const pkg = s.packages.find((p) => p.status === "published" && p.content.startDate > s.seededAt.slice(0, 10) && slotsLeft(p, s.bookings, s.payments) > 2 && !liveBookingOnTrip(s.bookings, travelerId, p.id))!;
  const r = requestBooking(s, {
    packageId: pkg.id,
    travelerId,
    travelerNames: ["Ben Lim"],
    travelerBirthdates: ["1995-04-12"],
    plan: "full",
    acknowledgedCloseTrips: true,
  });
  return { state: r.state, result: r.bookingId };
};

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

  it("gives two devices booking from the same data two ids, and keeps the loser's id on replay", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    await a.sync.run();
    await b.sync.run();
    const idA = a.commit(book);
    const idB = b.commit((s) => book(s, "u_cara"));
    expect(idA).not.toBe(idB);
    await a.sync.run();
    await b.sync.run(); // b loses the race: its booking is redone on a's data
    const ids = server.row!.data.bookings.map((x) => x.id);
    expect(ids).toContain(idA);
    expect(ids).toContain(idB);
    expect(new Set(ids).size).toBe(ids.length);
    expect(b.get().bookings.find((x) => x.id === idB)?.travelerId).toBe("u_cara");
  });

  it("does not book twice when the save went through but its reply was lost", async () => {
    const server = fakeServer();
    const a = device(server);
    await a.sync.run();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const id = a.commit(book);
    server.losePatchReply = true;
    await a.sync.run(); // saved, but this device never hears so
    await a.sync.run(); // takes the newer data, which already holds the booking
    warn.mockRestore();
    for (const s of [server.row!.data, a.get()]) expect(s.bookings.filter((x) => x.id === id)).toHaveLength(1);
    expect(a.dropped).toEqual([]);
  });

  it("does not report a sent receipt as not saved when the reply was lost", async () => {
    const server = fakeServer();
    const a = device(server);
    await a.sync.run();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const b = a.get().bookings.find((x) => x.travelerId === "u_ana" && x.packageId === "pk_pulag" && x.status === "awaiting_payment")!;
    const paymentId = a.commit((s) => {
      const next = submitReceipt(s, { bookingId: b.id, travelerId: "u_ana", method: "gcash", referenceNumber: "GC-4242", receiptName: "r.png", receiptData: null });
      return { state: next, result: next.payments.at(-1)!.id };
    });
    server.losePatchReply = true;
    await a.sync.run();
    await a.sync.run();
    warn.mockRestore();
    expect(a.dropped).toEqual([]);
    expect(server.row!.data.payments.filter((p) => p.id === paymentId)).toHaveLength(1);
  });

  it("does not book twice when another tab already sent this tab's booking", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server); // a second tab of the same browser
    await a.sync.run();
    await b.sync.run();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    server.down = true;
    const id = a.commit(book);
    await a.sync.run(); // offline: the booking waits on tab a
    b.load(a.get()); // tab b sees tab a's saved data
    b.act(say("from b"));
    await b.sync.run();
    server.down = false;
    await b.sync.run(); // b sends data that already holds a's booking
    await a.sync.run(); // a then redoes its booking on that data
    warn.mockRestore();
    expect(server.row!.data.bookings.filter((x) => x.id === id)).toHaveLength(1);
    expect(a.get().bookings.filter((x) => x.id === id)).toHaveLength(1);
    expect(texts(server.row!.data)).toEqual(["from b"]);
    expect(a.dropped).toEqual([]);
  });

  it("counts ids per prefix, so other records made first on replay do not shift the booking id", () => {
    let noteFirst = false;
    const run = stableIds((s: DbState) => {
      const before = noteFirst ? sendMessage(s, { channel: "dm:pk_siargao:u_ana", authorId: "u_ana", text: "hi" }) : s;
      return book(before);
    });
    const seed = createSeed();
    const first = run(seed).result;
    noteFirst = true;
    expect(run(seed).result).toBe(first);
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

  it("reports a refused replay once, with its reason, and still applies the other changes", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    await a.sync.run();
    await b.sync.run();
    a.act(say("only one"));
    b.act((s) => {
      if (texts(s).length) throw new RuleError("Sorry, the last seat was just taken.");
      return say("late")(s);
    });
    b.act(say("after"));
    await a.sync.run();
    await b.sync.run();
    await b.sync.run();
    expect(b.dropped).toEqual(["Sorry, the last seat was just taken."]);
    expect(texts(server.row!.data)).toEqual(["only one", "after"]);
    expect(texts(b.get())).toEqual(["only one", "after"]);
    expect(a.dropped).toEqual([]);
  });

  it("reports other errors with a plain sentence, never the raw error", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    await a.sync.run();
    await b.sync.run();
    a.act(say("first"));
    b.act((s) => {
      if (texts(s).length) throw new TypeError("Cannot read properties of undefined (reading 'x')");
      return say("late")(s);
    });
    await a.sync.run();
    await b.sync.run();
    expect(b.dropped).toHaveLength(1);
    expect(b.dropped[0]).not.toContain("undefined");
    expect(b.dropped[0]).toMatch(/changed on another device/);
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

describe("many devices going for the last seat at once", () => {
  it("gives it to exactly one, and tells the others", async () => {
    const seed = createSeed();
    const pkg = seed.packages.find((p) => p.status === "published" && p.content.startDate > seed.seededAt.slice(0, 10) && slotsLeft(p, seed.bookings, seed.payments) > 0)!;
    // Leave one seat, then let 20 devices ask for it from the same copy of the data.
    pkg.content.totalSlots -= slotsLeft(pkg, seed.bookings, seed.payments) - 1;
    const server = fakeServer();
    server.row = { data: seed, version: 1 };
    const devices = Array.from({ length: 20 }, () => device(server));
    await Promise.all(devices.map((d) => d.sync.run()));
    // A booking takes its seat only once paid: each device books and sends a receipt in one go.
    const ask = (ref: string) => (s: DbState) => {
      const r = requestBooking(s, { packageId: pkg.id, travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true });
      const paid = submitReceipt(r.state, { bookingId: r.bookingId, travelerId: "u_ben", method: "gcash", referenceNumber: ref, receiptName: "r.png", receiptData: null });
      return { state: paid, result: r.bookingId };
    };
    // Every device accepts its own booking, because none has seen the others yet.
    devices.forEach((d, i) => d.commit(ask(`REF${i}`)));
    for (let round = 0; round < 8; round += 1) await Promise.all(devices.map((d) => d.sync.run()));
    const saved = server.row!.data;
    expect(slotsLeft(saved.packages.find((p) => p.id === pkg.id)!, saved.bookings, saved.payments)).toBe(0);
    expect(saved.bookings.length).toBe(seed.bookings.length + 1);
    expect(devices.filter((d) => d.dropped.length)).toHaveLength(19);
  });
});

describe("change ids in the data", () => {
  it("works on older data without the list, keeps the newest ids up to the cap, and survives migrate", () => {
    const old = createSeed();
    expect(old.appliedOps).toBeUndefined();
    let s = markApplied(old, "first");
    expect(s.appliedOps).toEqual(["first"]);
    for (let i = 0; i < APPLIED_OPS_CAP; i += 1) s = markApplied(s, `op${i}`);
    expect(s.appliedOps).toHaveLength(APPLIED_OPS_CAP);
    expect(s.appliedOps).not.toContain("first");
    expect(s.appliedOps!.at(-1)).toBe(`op${APPLIED_OPS_CAP - 1}`);
    expect(migrate(JSON.parse(JSON.stringify(s)))?.appliedOps).toEqual(s.appliedOps);
    // A list that is not a list (hand-edited data) is treated as empty, not as an error.
    const odd = { ...old, appliedOps: "x" } as unknown as DbState;
    expect(once("a", (x) => ({ ...x, seq: x.seq + 1 }))(odd).appliedOps).toEqual(["a"]);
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
    const booking = seed.bookings.find((b) => b.status === "awaiting_payment" && !seed.payments.some((p) => p.bookingId === b.id))!;
    booking.holdExpiresAt = "2000-01-01T00:00:00Z";
    delete booking.dateChange;
    server.row = { data: seed, version: 1 };
    const a = device(server);
    await a.sync.run();
    expect(server.row.data.bookings.find((b) => b.id === booking.id)!.status).toBe("expired");
  });
});

describe("one account, one signed-in browser, through sharing", () => {
  const passwordHash = createSeed().users.find((u) => u.id === "u_ana")!.passwordHash!;
  const enter = (token: string) => (s: DbState) => signIn(s, { email: "ana@example.test", passwordHash, token }).state;

  it("signs the first browser out once the second one signs in", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    a.act(enter("a"));
    await a.sync.run();
    await b.sync.run();
    b.act(enter("b"));
    await b.sync.run();
    await a.sync.run();
    expect(a.get().sessionUserId).toBeNull();
    expect(a.get().signedOutElsewhere).toBe(true);
    expect(b.get().sessionUserId).toBe("u_ana");
    expect(server.row!.data.signedOutElsewhere).toBeUndefined();
  });
});

describe("a signed-in browser receiving other people's changes", () => {
  const passwordHash = createSeed().users.find((u) => u.id === "u_ana")!.passwordHash!;

  it("stays signed in", async () => {
    const server = fakeServer();
    const a = device(server);
    const b = device(server);
    a.act((s) => signIn(s, { email: "ana@example.test", passwordHash, token: "a" }).state);
    await a.sync.run();
    await b.sync.run();
    b.act(say("someone else did something"));
    await b.sync.run();
    await a.sync.run();
    expect(a.get().sessionUserId).toBe("u_ana");
    expect(a.dropped).toEqual([]);
  });
});

describe("a sign-in that had not been sent before the page reloaded", () => {
  const passwordHash = createSeed().users.find((u) => u.id === "u_ana")!.passwordHash!;
  const enter = (token: string) => (s: DbState) => signIn(s, { email: "ana@example.test", passwordHash, token }).state;

  it("is kept and sent, not treated as replaced by the older one", async () => {
    const server = fakeServer();
    const a = device(server);
    a.act(enter("old"));
    await a.sync.run();
    const b = device(server);
    await b.sync.run();
    // signs in, then reloads before anything is sent: the saved data remains, the unsent change does not
    const reloaded = device(server);
    reloaded.restore(enter("new")(b.get()));
    await reloaded.sync.run();
    expect(reloaded.get().sessionUserId).toBe("u_ana");
    expect(server.row!.data.sessions?.u_ana).toBe("new");
  });
});
