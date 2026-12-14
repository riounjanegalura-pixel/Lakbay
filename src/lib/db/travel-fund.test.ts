import { describe, expect, it } from "vitest";
import { reconcile, requestBooking, rescheduleDeparture, respondToDateChange, submitReceipt, verifyReceipt } from "./actions";
import { canRelease, heldAmount, manilaDate } from "./rules";
import { createSeed } from "./seed";
import { bookingView, fundsFor } from "./selectors";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** Ben paid ₱2,000 for a non-refundable trip that needs 5 joiners; the organizer then moves it. */
function setup(min = 5) {
  const s = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const make = (id: string, start: number, price: number) => {
    const pkg = { ...structuredClone(src), id };
    pkg.content = { ...pkg.content, startDate: day(start), endDate: day(start + 2), balanceDueDate: day(start - 30), pricePerSeat: price, downPaymentPerSeat: 500, minSlots: min, refundable: false, refundDaysBefore: undefined };
    s.packages.push(pkg);
    return pkg;
  };
  const org = make("pk_move", 60, 2000).organizerId;
  make("pk_next", 200, 1500);
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(s, { packageId: "pk_move", travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" }, NOW);
  let state = r.state;
  state = submitReceipt(state, { bookingId: r.bookingId, travelerId: ben, method: "gcash", referenceNumber: "R1", receiptName: "r.png", receiptData: null }, NOW);
  state = verifyReceipt(state, { paymentId: state.payments.at(-1)!.id, adminId: admin, amountReceived: 2000 }, NOW);
  state = rescheduleDeparture(state, { packageId: "pk_move", organizerId: org, startDate: day(90), endDate: day(92), reason: "Not enough joiners" }, NOW);
  return { s: state, id: r.bookingId, org, ben, admin };
}
type X = ReturnType<typeof setup>;
const decline = (x: X, choice: "refund" | "fund", s = x.s) => respondToDateChange(s, { bookingId: x.id, travelerId: x.ben, accept: false, choice }, NOW);
const book = (x: X, s: DbState, packageId = "pk_next") => {
  const fund = s.travelFunds![0];
  return requestBooking(s, { packageId, travelerId: x.ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", useFundId: fund.id, acknowledgedCloseTrips: true }, NOW);
};

describe("a trip moved for too few joiners", () => {
  it("marks the date change, only when the minimum was not reached", () => {
    expect(setup(5).s.bookings.at(-1)!.dateChange?.cause).toBe("minimum");
    expect(setup(1).s.bookings.at(-1)!.dateChange?.cause).toBeUndefined();
  });

  it("refunds 100% on request, even on a non-refundable package", () => {
    const x = setup();
    const s = decline(x, "refund");
    expect(s.refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: 2000 });
    expect(s.travelFunds ?? []).toEqual([]);
  });

  it("or keeps the money as a travel fund for one year, with no refund", () => {
    const x = setup();
    const s = decline(x, "fund");
    expect(s.travelFunds).toMatchObject([{ travelerId: x.ben, organizerId: x.org, amount: 2000, expiresOn: day(365), sourceBookingId: x.id }]);
    expect(s.refunds.filter((r) => r.bookingId === x.id)).toEqual([]);
    expect(bookingView(s, x.id)!.seatGivenUp).toBe(false);
    // The money is the traveler's: it is never released to the organizer from the old booking.
    expect(heldAmount(x.id, s.payments, s.refunds, s.travelFunds)).toBe(0);
    expect(canRelease(s, x.id, new Date(NOW.getTime() + 300 * 86_400_000))).toBe(false);
  });

  it("offers a fund only for a minimum move, and not once the money was released", () => {
    expect(() => decline(setup(1), "fund")).toThrow(/travel fund/i);
    const x = setup();
    x.s.bookings.find((b) => b.id === x.id)!.release = { at: NOW.toISOString(), amount: 1800, cut: 200 };
    expect(() => decline(x, "fund")).toThrow(/travel fund/i);
  });
});

describe("a trip moved for a calamity", () => {
  // Minimum already reached (1 needed), but the organizer says it is weather: not their fault.
  const moved = (cause?: "calamity" | "other") => {
    const x = setup(1);
    const b = x.s.bookings.find((y) => y.id === x.id)!;
    const pkg = x.s.packages.find((p) => p.id === "pk_move")!;
    delete b.dateChange;
    const s = rescheduleDeparture(
      { ...x.s, bookings: x.s.bookings.map((y) => (y.id === x.id ? b : y)) },
      { packageId: "pk_move", organizerId: x.org, startDate: day(120), endDate: day(122), reason: "Typhoon warning", ...(cause ? { cause } : {}) },
      NOW,
    );
    return { ...x, s, pkg };
  };

  it("marks the date change as a calamity and lets the traveler pick a fund", () => {
    const x = moved("calamity");
    expect(x.s.bookings.find((b) => b.id === x.id)!.dateChange?.cause).toBe("calamity");
    const s = respondToDateChange(x.s, { bookingId: x.id, travelerId: x.ben, accept: false, choice: "fund" }, NOW);
    expect(s.travelFunds).toMatchObject([{ travelerId: x.ben, organizerId: x.org, amount: 2000 }]);
    expect(s.refunds.filter((r) => r.bookingId === x.id)).toEqual([]);
  });

  it("gives no fund for another reason when the minimum was reached, and none after the release", () => {
    const other = moved("other");
    expect(other.s.bookings.find((b) => b.id === other.id)!.dateChange?.cause).toBeUndefined();
    expect(() => respondToDateChange(other.s, { bookingId: other.id, travelerId: other.ben, accept: false, choice: "fund" }, NOW)).toThrow(/travel fund/i);
    const x = moved("calamity");
    x.s.bookings.find((b) => b.id === x.id)!.release = { at: NOW.toISOString(), amount: 1800, cut: 200 };
    expect(() => respondToDateChange(x.s, { bookingId: x.id, travelerId: x.ben, accept: false, choice: "fund" }, NOW)).toThrow(/travel fund/i);
  });
});

describe("using a travel fund", () => {
  it("is offered only for that organizer and not after it expires", () => {
    const x = setup();
    const s = decline(x, "fund");
    expect(fundsFor(s, x.ben, x.org, NOW)).toHaveLength(1);
    expect(fundsFor(s, x.ben, "u_org2", NOW)).toEqual([]);
    expect(fundsFor(s, x.ben, x.org, new Date(NOW.getTime() + 366 * 86_400_000))).toEqual([]);
  });

  it("pays up to the total as soon as the booking is made and keeps the rest", () => {
    const x = setup();
    const r = book(x, decline(x, "fund"));
    const s = r.state;
    expect(s.payments.find((p) => p.bookingId === r.bookingId)).toMatchObject({ method: "fund", amount: 1500, status: "verified" });
    expect(s.travelFunds![0].amount).toBe(500);
    expect(s.bookings.find((b) => b.id === r.bookingId)!.status).toBe("confirmed");
  });

  it("part-pays a booking at once, holding its seat, and gets its money back when the booking expires", () => {
    const x = setup();
    const funded = decline(x, "fund");
    funded.packages.find((p) => p.id === "pk_next")!.content.pricePerSeat = 3000;
    const big = book(x, funded);
    const booked = big.state;
    expect(booked.travelFunds![0].amount).toBe(0);
    expect(booked.bookings.find((b) => b.id === big.bookingId)!.status).toBe("awaiting_payment");
    const expired = reconcile(booked, new Date(NOW.getTime() + 25 * 3_600_000));
    expect(expired.travelFunds![0].amount).toBe(2000);
    expect(expired.refunds.filter((f) => f.bookingId === big.bookingId)).toEqual([]);
  });
});
