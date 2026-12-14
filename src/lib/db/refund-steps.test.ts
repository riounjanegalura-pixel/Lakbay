import { describe, expect, it } from "vitest";
import {
  cancelDeparture,
  cancelForCredit,
  cancelOverdueBooking,
  recordRefund,
  releasePayout,
  releaseSeat,
  requestBooking,
  rescheduleDeparture,
  respondToDateChange,
  submitReceipt,
  verifyReceipt,
} from "./actions";
import { GRACE_MS, endOfDay, manilaDate, refundAfterFee, releaseDate } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const PKG = "pk_refunds";
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** Ben's confirmed booking on a ₱2,000 trip (₱500 down) in 60 days, with `paid` verified. */
function setup(paid: 500 | 2000 = 2000, content: { refundable?: boolean; processingFeePercent?: number } = {}) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG };
  pkg.content = {
    ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500,
    refundable: undefined, refundDaysBefore: undefined, processingFeePercent: undefined, ...content,
  };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  const admin = s.users.find((u) => u.role === "admin")!;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
  const plan = paid === 2000 ? "full" : "down_plus_balance";
  const r = requestBooking(s, { packageId: PKG, travelerId: ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan, refundGcash: "09171234567" }, NOW);
  let state = r.state;
  state = submitReceipt(state, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
  state = verifyReceipt(state, { paymentId: state.payments.at(-1)!.id, adminId: admin.id, amountReceived: paid }, NOW);
  return { s: state, id: r.bookingId, ben: ben.id, admin: admin.id, org: pkg.organizerId };
}
type X = ReturnType<typeof setup>;
const refund = (x: X, s: DbState) => s.refunds.filter((r) => r.bookingId === x.id).at(-1)!;
const record = (x: X, s: DbState, actorId: string, reference = "GC-9") => recordRefund(s, { refundId: refund(x, s).id, actorId, reference }, NOW);
const cancelTrip = (x: X, s = x.s) => cancelDeparture(s, { packageId: PKG, organizerId: x.org, reason: "Boat broke" }, NOW);

describe("processing fee", () => {
  it("rounds to whole pesos", () => {
    expect(refundAfterFee(2000, 10)).toBe(1800);
    expect(refundAfterFee(1005, 10)).toBe(904);
    expect(refundAfterFee(500, 0)).toBe(500);
  });

  it("is kept when the traveler cancels in the window, 10% unless the package says otherwise", () => {
    const credit = (x: X) => cancelForCredit(x.s, { bookingId: x.id, travelerId: x.ben }, NOW).credits.at(-1)!.total;
    expect(credit(setup())).toBe(1800);
    expect(credit(setup(2000, { processingFeePercent: 25 }))).toBe(1500);
  });

  it("is not taken off the down payment: it is kept when the balance was never paid", () => {
    const x = setup(500);
    const at = new Date(endOfDay(day(30)).getTime() + GRACE_MS);
    const s = cancelOverdueBooking(x.s, { bookingId: x.id, organizerId: x.org, reason: "No balance" }, at);
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });
});

describe("everything paid comes back", () => {
  it("when the organizer cancels, with the organizer step already done", () => {
    const x = setup();
    expect(refund(x, cancelTrip(x))).toMatchObject({ amount: 2000, status: "approved" });
  });

  it("when the traveler declines new dates, even on a non-refundable booking", () => {
    const x = setup(2000, { refundable: false });
    const moved = rescheduleDeparture(x.s, { packageId: PKG, organizerId: x.org, startDate: day(90), endDate: day(92), reason: "Typhoon" }, NOW);
    const s = respondToDateChange(moved, { bookingId: x.id, travelerId: x.ben, accept: false }, NOW);
    expect(refund(x, s)).toMatchObject({ amount: 2000, status: "approved" });
    expect(s.bookings.find((b) => b.id === x.id)!.seatsKept).toBeUndefined();
  });

  it("when a traveler who gave up a seat sees the whole trip cancelled", () => {
    const x = setup(2000, { refundable: false });
    const gaveUp = releaseSeat(x.s, { bookingId: x.id, travelerId: x.ben }, NOW);
    expect(refund(x, cancelTrip(x, gaveUp))).toMatchObject({ amount: 2000, status: "approved" });
  });

  it("keeps one refund when the trip is cancelled twice over", () => {
    const x = setup();
    const s = cancelTrip(x);
    expect(s.refunds.filter((r) => r.bookingId === x.id)).toHaveLength(1);
    expect(refund(x, s)).toMatchObject({ amount: 2000, status: "approved", mandatory: true });
  });
});

describe("sending the money", () => {
  it("is recorded by Lakbay before release, with a reference", () => {
    const x = setup();
    const s = cancelTrip(x);
    expect(() => record(x, s, x.org)).toThrow();
    expect(() => record(x, s, x.admin, "  ")).toThrow(/reference/i);
    expect(refund(x, record(x, s, x.admin))).toMatchObject({ status: "recorded", reference: "GC-9" });
  });

  it("is recorded by the organizer after release", () => {
    const x = setup();
    const c = x.s.packages.find((p) => p.id === PKG)!.content;
    const after = new Date(endOfDay(releaseDate(x.s.bookings.find((b) => b.id === x.id)!, c)).getTime() + 1);
    const released = releasePayout(x.s, { adminId: x.admin, bookingId: x.id }, after);
    const s = cancelTrip(x, released);
    expect(() => record(x, s, x.admin)).toThrow();
    expect(refund(x, record(x, s, x.org))).toMatchObject({ status: "recorded", amount: 2000 });
  });
});

describe("next step shown to the traveler", () => {
  it("says who the refund is waiting on", () => {
    const x = setup();
    const next = (s: DbState) => bookingView(s, x.id)!.nextAction;
    expect(next(cancelTrip(x))).toMatchObject({ waitingOn: "lakbay", detail: expect.stringMatching(/Lakbay sends/) });
    const noNumber = { ...x.s, bookings: x.s.bookings.map((b) => (b.id === x.id ? { ...b, refundGcash: undefined } : b)) };
    expect(next(cancelTrip(x, noNumber))).toMatchObject({ waitingOn: "traveler", detail: expect.stringMatching(/Lakbay credit/) });
  });
});
