import { afterEach, describe, expect, it, vi } from "vitest";
import type { DbState } from "./types";

const OLD_STANDARD =
  "Full refund of verified payments if you cancel 14 or more days before departure. 50% from 7 to 13 days. No refund within 6 days. If the organizer cancels, you get a full refund.";

// A seed package whose id is NOT one of the old seed ids: only an own key may count as an old seed id.
vi.mock("./seed", async (importOriginal) => {
  const real = await importOriginal<typeof import("./seed")>();
  const createSeed: typeof real.createSeed = (...args) => {
    const s = real.createSeed(...args);
    const base = s.packages.find((p) => p.id === "pk_siargao")!;
    s.packages.push({ ...structuredClone(base), id: "pk_extra" });
    return s;
  };
  return { ...real, createSeed };
});

const { migrate } = await import("./migrate");
const { createSeed } = await import("./seed");

afterEach(() => {
  delete (Object.prototype as Record<string, unknown>).pk_extra;
});

describe("migrate only treats its own old seed ids as seed packages", () => {
  it("ignores an id that only shows up through the prototype", () => {
    const s = structuredClone(createSeed(new Date("2026-12-01T02:00:00Z"))) as DbState;
    s.version = 2;
    for (const b of s.bookings) delete b.refundTerms;
    const extra = s.packages.find((p) => p.id === "pk_extra")!;
    delete extra.content.refundable;
    delete extra.content.refundDaysBefore;
    extra.content.refundPolicy = OLD_STANDARD;
    const before = structuredClone(extra);

    (Object.prototype as Record<string, unknown>).pk_extra = OLD_STANDARD;
    const out = migrate(s)!;
    expect(out.packages.find((p) => p.id === "pk_extra")).toEqual(before);
  });
});
