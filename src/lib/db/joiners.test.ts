import { describe, expect, it } from "vitest";
import { cancelBooking, reconcile, requestBooking, type RequestBookingInput } from "./actions";
import { liveBookingOnTrip, manilaDate } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const DAY = 86_400_000;
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * DAY));
const PKG = "pk_joiners";

/** A 12-slot trip, and no earlier bookings for Ben or Ana. */
function world(childPrice?: number): DbState {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG, status: "published" as const };
  pkg.content = { ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), totalSlots: 12, childPricePerSeat: childPrice, infantPricePerSeat: undefined };
  s.packages.push(pkg);
  s.bookings = s.bookings.filter((b) => b.travelerId !== "u_ben" && b.travelerId !== "u_ana");
  return s;
}

function book(s: DbState, joiners = 1, extra: Partial<RequestBookingInput> = {}, now = NOW) {
  return requestBooking(
    s,
    {
      packageId: PKG,
      travelerId: "u_ben",
      travelerNames: Array.from({ length: joiners }, (_, i) => `Joiner ${i + 1}`),
      travelerBirthdates: Array.from({ length: joiners }, (_, i) => (i === 0 ? "1995-04-12" : "")),
      plan: "full",
      acknowledgedCloseTrips: true,
      ...extra,
    },
    now,
  );
}

describe("more than 4 joiners", () => {
  it("accepts 9 on a 12-slot trip, with no refund GCash number", () => {
    const r = book(world(), 9);
    const b = r.state.bookings.find((x) => x.id === r.bookingId)!;
    expect(b.seats).toBe(9);
    expect(b.refundGcash).toBeUndefined();
  });
  it("refuses 13 on a 12-slot trip", () => {
    expect(() => book(world(), 13)).toThrow(/Only 12 slots left/);
  });
  it("needs the other joiners' birth dates only with child or infant prices", () => {
    expect(() => book(world(), 3)).not.toThrow();
    expect(() => book(world(500), 3)).toThrow(/birth date/);
  });
  it("always needs the booker's birth date and refuses a bad one for anyone", () => {
    expect(() => book(world(), 1, { travelerBirthdates: [""] })).toThrow(/birth date/);
    expect(() => book(world(), 2, { travelerBirthdates: ["1995-04-12", "nope"] })).toThrow(/birth date/);
  });
});

describe("one live booking per trip", () => {
  it("refuses a second one and finds the first", () => {
    const a = book(world());
    expect(() => book(a.state)).toThrow(/already have a booking/);
    expect(liveBookingOnTrip(a.state.bookings, "u_ben", PKG)?.id).toBe(a.bookingId);
  });
  it.each(["confirmed", "completed"] as const)("a %s booking is live", (status) => {
    const a = book(world());
    a.state.bookings.find((b) => b.id === a.bookingId)!.status = status;
    expect(() => book(a.state)).toThrow(/already have a booking/);
  });
  it("accepts it again after a cancel", () => {
    const a = book(world());
    const s = cancelBooking(a.state, { bookingId: a.bookingId, travelerId: "u_ben" }, NOW);
    expect(() => book(s)).not.toThrow();
  });
  it("accepts it again after the unpaid booking expires", () => {
    const a = book(world());
    const later = new Date(NOW.getTime() + 2 * DAY);
    const s = reconcile(a.state, later);
    expect(() => book(s, 1, {}, later)).not.toThrow();
  });
  it("leaves other accounts alone", () => {
    const a = book(world());
    expect(() => book(a.state, 1, { travelerId: "u_ana" })).not.toThrow();
  });
});
