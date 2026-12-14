import { describe, expect, it } from "vitest";
import { migrate, parseSaved } from "./migrate";
import { SEED_HASH, SEED_SALT } from "@/lib/password";
import { DB_VERSION, createSeed } from "./seed";
import type { DbState, Package } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");

const OLD_STANDARD =
  "Full refund of verified payments if you cancel 14 or more days before departure. 50% from 7 to 13 days. No refund within 6 days. If the organizer cancels, you get a full refund.";
const OLD_STRICT =
  "Down payment is non-refundable once approved. Balance is refunded in full if you cancel 10 or more days before departure. If the organizer cancels, you get a full refund.";

const pkg = (s: DbState, id: string) => s.packages.find((p) => p.id === id)!;

/** Saved data as a v2 build (before refund terms existed) would have written it. */
function v2(): DbState {
  const s = structuredClone(createSeed(NOW)) as DbState;
  s.version = 2;
  for (const p of s.packages) {
    delete p.content.refundable;
    delete p.content.refundDaysBefore;
    if (p.content.refundPolicy) p.content.refundPolicy = p.id === "pk_batanes" ? OLD_STRICT : OLD_STANDARD;
  }
  for (const b of s.bookings) delete b.refundTerms;
  // A package an organizer created in this browser.
  const own: Package = {
    ...structuredClone(pkg(s, "pk_siargao")),
    id: "pk_user_1",
    content: { ...structuredClone(pkg(s, "pk_siargao").content), refundPolicy: "My own words." },
  };
  s.packages.push(own);
  s.bookings.push({ ...structuredClone(s.bookings[0]), id: "bk_user_1", packageId: "pk_user_1" });
  s.sessionUserId = "u_ben";
  s.messages.push({ id: "m_1" } as DbState["messages"][number]);
  return s;
}

describe("migrate", () => {
  it("rejects anything that is not v2 or v3 saved data", () => {
    expect(migrate(null)).toBeNull();
    expect(migrate(undefined)).toBeNull();
    expect(migrate("x")).toBeNull();
    expect(migrate(42)).toBeNull();
    expect(migrate([])).toBeNull();
    expect(migrate({ version: 1 })).toBeNull();
    expect(migrate({ ...createSeed(NOW), version: 1 })).toBeNull();
    expect(migrate({ ...createSeed(NOW), version: 99 })).toBeNull();
    expect(migrate({ version: 2 })).toBeNull();
    expect(migrate({ version: 3 })).toBeNull();
    expect(migrate({ ...createSeed(NOW), packages: null })).toBeNull();
    expect(migrate({ ...v2(), bookings: "nope" })).toBeNull();
    expect(migrate({ ...v2(), packages: [null] })).toBeNull();
    expect(migrate({ ...v2(), packages: [{ id: "pk_x" }] })).toBeNull();
    expect(migrate({ ...v2(), bookings: [42] })).toBeNull();
  });

  it("rejects lists whose items are not objects with a string id, and bad top-level fields", () => {
    const seed = createSeed(NOW);
    expect(migrate({ ...seed, users: [{ name: "x" }] })).toBeNull();
    expect(migrate({ ...seed, users: [{ id: 7 }] })).toBeNull();
    expect(migrate({ ...seed, organizers: [{ id: "u_org1" }] })).toBeNull(); // organizers key on userId
    expect(migrate({ ...seed, payments: [null] })).toBeNull();
    expect(migrate({ ...seed, refunds: ["r"] })).toBeNull();
    expect(migrate({ ...seed, reviews: [{}] })).toBeNull();
    expect(migrate({ ...seed, questions: [[]] })).toBeNull();
    expect(migrate({ ...seed, messages: [{ id: null }] })).toBeNull();
    expect(migrate({ ...seed, announcements: [1] })).toBeNull();
    expect(migrate({ ...seed, notifications: [{}] })).toBeNull();
    expect(migrate({ ...seed, reports: [{}] })).toBeNull();
    expect(migrate({ ...v2(), seq: "1" })).toBeNull();
    expect(migrate({ ...seed, demoOffsetMs: undefined })).toBeNull();
    expect(migrate({ ...seed, seededAt: 5 })).toBeNull();
    expect(migrate({ ...seed, sessionUserId: 3 })).toBeNull();
    // The seed itself, with organizers keyed on userId, is fine.
    expect(migrate(seed)).toBe(seed);
  });

  it("returns current-version data as it is", () => {
    const s = createSeed(NOW);
    expect(DB_VERSION).toBe(8);
    expect(migrate(s)).toBe(s);
  });

  it("loads data saved with the old demo clock ahead at real time", () => {
    const s = createSeed(NOW);
    expect(migrate({ ...s, demoOffsetMs: 7 * 86_400_000 })).toEqual(s);
    expect(migrate({ ...v2(), demoOffsetMs: 86_400_000 })!.demoOffsetMs).toBe(0);
    expect(parseSaved(JSON.stringify({ ...s, demoOffsetMs: 86_400_000 }))!.demoOffsetMs).toBe(0);
  });

  it("upgrades v2 to the current version", () => {
    const out = migrate(v2())!;
    expect(out).not.toBeNull();
    expect(out.version).toBe(DB_VERSION);
  });

  it("keeps users, messages, session and other data unchanged", () => {
    const before = v2();
    const out = migrate(structuredClone(before))!;
    expect(out.users).toEqual(before.users);
    expect(out.messages).toEqual(before.messages);
    expect(out.sessionUserId).toBe("u_ben");
    expect(out.payments).toEqual(before.payments);
    expect(out.organizers).toEqual(before.organizers);
    expect(out.notifications).toEqual(before.notifications);
    expect(out.seq).toBe(before.seq);
    expect(out.seededAt).toBe(before.seededAt);
  });

  it("gives seed packages their refund terms and the new seed text when the text was the old seed text", () => {
    const seed = createSeed(NOW);
    const out = migrate(v2())!;
    const siargao = pkg(out, "pk_siargao").content;
    expect(siargao.refundable).toBe(true);
    expect(siargao.refundDaysBefore).toBe(14);
    expect(siargao.refundPolicy).toBe(pkg(seed, "pk_siargao").content.refundPolicy);
    const batanes = pkg(out, "pk_batanes").content;
    expect(batanes.refundable).toBe(false);
    expect(batanes.refundDaysBefore).toBeUndefined();
    expect(batanes.refundPolicy).toBe(pkg(seed, "pk_batanes").content.refundPolicy);
    // The draft has no terms in the seed: nothing to add.
    const draft = pkg(out, "pk_draft").content;
    expect(draft.refundable).toBeUndefined();
    expect(draft.refundDaysBefore).toBeUndefined();
    expect(draft.refundPolicy).toBe("");
  });

  it("leaves a seed package whose refund text the organizer changed with no terms added", () => {
    const s = v2();
    pkg(s, "pk_elnido").content.refundPolicy = "Edited by the organizer.";
    // Old text of a different package does not count.
    pkg(s, "pk_coron").content.refundPolicy = OLD_STRICT;
    s.bookings.push({ ...structuredClone(s.bookings[0]), id: "bk_elnido", packageId: "pk_elnido" });
    const before = structuredClone(s);
    const out = migrate(s)!;
    expect(pkg(out, "pk_elnido").content).toEqual(pkg(before, "pk_elnido").content);
    expect(pkg(out, "pk_coron").content).toEqual(pkg(before, "pk_coron").content);
    const elnidoBooking = out.bookings.find((b) => b.id === "bk_elnido")!;
    expect(elnidoBooking.refundTerms).toEqual({ refundPolicy: "Edited by the organizer." });
  });

  it("keeps a post-39710a8 choice of refundable with no window (both fields unset on purpose)", () => {
    // v2 written after refund terms existed: the organizer chose "Refundable, no window"
    // and rewrote the text; the editor saves both fields unset.
    const s = structuredClone(createSeed(NOW)) as DbState;
    s.version = 2;
    for (const b of s.bookings) delete b.refundTerms;
    const siargao = pkg(s, "pk_siargao").content;
    delete siargao.refundable;
    delete siargao.refundDaysBefore;
    siargao.refundPolicy = "Full refund any time before departure.";
    const out = migrate(structuredClone(s))!;
    expect(pkg(out, "pk_siargao").content).toEqual(siargao);
    for (const b of out.bookings.filter((x) => x.packageId === "pk_siargao")) {
      expect(b.refundTerms).toEqual({ refundPolicy: "Full refund any time before departure." });
    }
    // Packages that already had terms are kept as they are.
    expect(pkg(out, "pk_elnido").content).toEqual(pkg(s, "pk_elnido").content);
    expect(pkg(out, "pk_batanes").content).toEqual(pkg(s, "pk_batanes").content);
  });

  it("upgrades a pending edit that kept the old seed text, the same way as the package", () => {
    const s = v2();
    const p = pkg(s, "pk_batanes");
    p.pendingEdit = { ...structuredClone(p.content), pricePerSeat: 19900 };
    const out = migrate(s)!;
    const q = pkg(out, "pk_batanes");
    expect(q.pendingEdit!.refundable).toBe(false);
    expect(q.pendingEdit!.refundDaysBefore).toBeUndefined();
    expect(q.pendingEdit!.refundPolicy).toBe(q.content.refundPolicy);
    // The only difference left is the price the organizer changed.
    expect({ ...q.pendingEdit, pricePerSeat: 0 }).toEqual({ ...q.content, pricePerSeat: 0 });
  });

  it("leaves a pending edit that rewrote the refund text", () => {
    const s = v2();
    const p = pkg(s, "pk_batanes");
    p.pendingEdit = { ...structuredClone(p.content), refundPolicy: "New words from the organizer." };
    const out = migrate(structuredClone(s))!;
    expect(pkg(out, "pk_batanes").pendingEdit).toEqual(p.pendingEdit);
    expect(pkg(out, "pk_batanes").content.refundable).toBe(false);
  });

  it("leaves pending edits of user-created packages untouched", () => {
    const s = v2();
    const own = pkg(s, "pk_user_1");
    own.pendingEdit = { ...structuredClone(own.content), refundPolicy: OLD_STANDARD };
    const out = migrate(structuredClone(s))!;
    expect(pkg(out, "pk_user_1")).toEqual(own);
  });

  it("leaves a seed package alone once either refund field is set", () => {
    const s = v2();
    pkg(s, "pk_siargao").content.refundable = false;
    pkg(s, "pk_elnido").content.refundDaysBefore = 3;
    const out = migrate(s)!;
    expect(pkg(out, "pk_siargao").content).toEqual(pkg(s, "pk_siargao").content);
    expect(pkg(out, "pk_elnido").content).toEqual(pkg(s, "pk_elnido").content);
  });

  it("leaves user-created packages untouched", () => {
    const before = v2();
    const out = migrate(structuredClone(before))!;
    expect(pkg(out, "pk_user_1")).toEqual(pkg(before, "pk_user_1"));
  });

  it("gives every booking without refund terms the terms of its migrated package", () => {
    const out = migrate(v2())!;
    for (const b of out.bookings) {
      const c = pkg(out, b.packageId).content;
      const expected: Record<string, unknown> = { refundPolicy: c.refundPolicy };
      if (c.refundable !== undefined) expected.refundable = c.refundable;
      if (c.refundDaysBefore !== undefined) expected.refundDaysBefore = c.refundDaysBefore;
      expect(b.refundTerms).toEqual(expected);
    }
    const batanes = out.bookings.find((b) => b.packageId === "pk_batanes")!;
    expect(batanes.refundTerms?.refundable).toBe(false);
    const own = out.bookings.find((b) => b.id === "bk_user_1")!;
    expect(own.refundTerms).toEqual({ refundPolicy: "My own words." });
  });

  it("keeps refund terms a booking already has, and other booking fields", () => {
    const s = v2();
    const terms = { refundable: false, refundPolicy: "Agreed earlier." };
    s.bookings[2].refundTerms = terms;
    const out = migrate(structuredClone(s))!;
    expect(out.bookings[2].refundTerms).toEqual(terms);
    out.bookings.forEach((b, i) => {
      expect({ ...b, refundTerms: undefined }).toEqual({ ...s.bookings[i], refundTerms: undefined });
    });
  });

  it("drops a refund window that is not a whole number of days, 0 or more, from the package and the booking", () => {
    for (const bad of [-5, 1.5, Number.NaN, "7", null] as unknown[]) {
      const s = v2();
      const own = pkg(s, "pk_user_1");
      own.content.refundable = true;
      (own.content as unknown as Record<string, unknown>).refundDaysBefore = bad;
      own.pendingEdit = { ...structuredClone(own.content), pricePerSeat: 1 };
      const out = migrate(s)!;
      const c = pkg(out, "pk_user_1").content;
      expect("refundDaysBefore" in c).toBe(false);
      expect(c.refundable).toBe(true);
      expect("refundDaysBefore" in pkg(out, "pk_user_1").pendingEdit!).toBe(false);
      const terms = out.bookings.find((b) => b.id === "bk_user_1")!.refundTerms!;
      expect(terms).toEqual({ refundable: true, refundPolicy: "My own words." });
    }
    // Whole numbers, 0 included, are kept.
    for (const good of [0, 10]) {
      const s = v2();
      pkg(s, "pk_user_1").content.refundDaysBefore = good;
      const out = migrate(s)!;
      expect(pkg(out, "pk_user_1").content.refundDaysBefore).toBe(good);
      expect(out.bookings.find((b) => b.id === "bk_user_1")!.refundTerms!.refundDaysBefore).toBe(good);
    }
  });

  it("leaves a booking whose package is gone without refund terms", () => {
    const s = v2();
    s.bookings[0].packageId = "pk_deleted";
    const out = migrate(s)!;
    expect(out.bookings[0].refundTerms).toBeUndefined();
  });

  it("does not change the object it was given", () => {
    const s = v2();
    const copy = structuredClone(s);
    migrate(s);
    expect(s).toEqual(copy);
  });
});

describe("parseSaved", () => {
  it("parses and migrates saved text, and returns null for bad text", () => {
    expect(parseSaved(JSON.stringify(v2()))?.version).toBe(DB_VERSION);
    expect(parseSaved(JSON.stringify(createSeed(NOW)))?.version).toBe(DB_VERSION);
    expect(parseSaved("{not json")).toBeNull();
    expect(parseSaved("")).toBeNull();
    expect(parseSaved(null)).toBeNull();
    expect(parseSaved('{"version":1}')).toBeNull();
  });
});

describe("version 3 to 4", () => {
  it("version 3 walk-in bookings are dropped", () => {
    const raw = structuredClone(createSeed(NOW)) as DbState;
    raw.version = 3;
    const before = structuredClone(raw);
    const walk = { ...structuredClone(raw.bookings[0]), id: "bk_walk", travelerId: "walkin:bk_walk", walkIn: { phone: "09171234567" } };
    raw.bookings.push(walk);
    raw.payments.push({ ...structuredClone(raw.payments[0]), id: "pay_walk", bookingId: "bk_walk" });
    raw.refunds.push({ id: "rf_walk", bookingId: "bk_walk", amount: 100, reason: "x", origin: "organizer", status: "approved", requestedAt: NOW.toISOString() });

    const next = migrate(raw)!;
    expect(next.version).toBe(DB_VERSION);
    expect(next.bookings).toEqual(before.bookings);
    expect(next.payments).toEqual(before.payments);
    expect(next.refunds).toEqual(before.refunds);
  });
});

describe("version 4 to 5", () => {
  it("gives the sample trips a cover and leaves other trips alone", () => {
    const raw = structuredClone(createSeed(NOW)) as unknown as Record<string, unknown> & { version: number; packages: { id: string; content: { photos: string[] } }[] };
    raw.version = 4;
    for (const p of raw.packages) p.content.photos = [];
    raw.packages.push({ ...structuredClone(raw.packages[0]), id: "pk_made_by_organizer" });
    const next = migrate(raw)!;
    expect(next.version).toBe(DB_VERSION);
    expect(next.packages.find((p) => p.id === "pk_siargao")!.content.photos).toHaveLength(1);
    expect(next.packages.find((p) => p.id === "pk_made_by_organizer")!.content.photos).toHaveLength(0);
  });
});

describe("version 5 to 6", () => {
  it("gives .test accounts without a password the demo pair and leaves others alone", () => {
    const raw = structuredClone(createSeed(NOW)) as unknown as Record<string, unknown> & { version: number; users: Record<string, unknown>[] };
    raw.version = 5;
    for (const u of raw.users) { delete u.salt; delete u.passwordHash; }
    raw.users.push({ id: "u_real", name: "Real Person", email: "real@gmail.com", phone: "", role: "traveler" });
    raw.users.push({ id: "u_keep", name: "Keep Pw", email: "keep@example.test", phone: "", role: "traveler", salt: "x", passwordHash: "y" });
    const next = migrate(raw)!;
    expect(next.version).toBe(DB_VERSION);
    expect(next.users.find((u) => u.id === "u_ana")).toMatchObject({ salt: SEED_SALT, passwordHash: SEED_HASH });
    expect(next.users.find((u) => u.id === "u_real")!.passwordHash).toBeUndefined();
    expect(next.users.find((u) => u.id === "u_keep")).toMatchObject({ salt: "x", passwordHash: "y" });
  });
});

describe("version 6 to 7", () => {
  it("turns a request waiting for the organizer into a booking waiting for payment", () => {
    const raw = structuredClone(createSeed(NOW)) as unknown as Record<string, unknown> & { version: number; bookings: Record<string, unknown>[] };
    raw.version = 6;
    const old = raw.bookings[0];
    Object.assign(old, { status: "pending", holdReason: "organizer_reply", useFundId: "tf_1" });
    const other = raw.bookings[2];
    const next = migrate(raw)!;
    expect(next.version).toBe(DB_VERSION);
    const b = next.bookings.find((x) => x.id === old.id)!;
    expect(b.status).toBe("awaiting_payment");
    expect(b.holdReason).toBe("receipt_upload");
    expect(b.holdExpiresAt).toBe(old.holdExpiresAt);
    expect("useFundId" in b).toBe(false);
    expect(next.bookings.find((x) => x.id === other.id)).toEqual(other);
  });
});
