import { describe, expect, it } from "vitest";
import {
  approveBooking, approveRefund, cancelDeparture, createReport, reconcile, rejectRefund, requestBooking,
  requestRefund, rescheduleDeparture, resolveReport, respondToDateChange, submitReceipt, verifyReceipt,
} from "./actions";
import { endOfDay, manilaDate } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));
const AFTER_TRIP = new Date(endOfDay(day(62)).getTime() + 60_000);

function setup(plan: "full" | "down_plus_balance" = "full", paid = 2000) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: "pk_fix" };
  pkg.content = { ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500, minSlots: 5, refundable: undefined, refundDaysBefore: undefined };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(s, { packageId: "pk_fix", travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan }, NOW);
  let state = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  const x = { id: r.bookingId, ben, admin, org: pkg.organizerId };
  state = send(x, state);
  state = verify(x, state, paid);
  return { ...x, s: state };
}
type X = { id: string; ben: string; admin: string; org: string };
function send(x: X, s: DbState, at = NOW) {
  return submitReceipt(s, { bookingId: x.id, travelerId: x.ben, method: "gcash", referenceNumber: `R1-${s.payments.length}`, receiptName: "r.png", receiptData: null }, at);
}
function verify(x: X, s: DbState, amountReceived: number, at = NOW) {
  return verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: x.admin, amountReceived }, at);
}
const move = (x: X, s: DbState) => rescheduleDeparture(s, { packageId: "pk_fix", organizerId: x.org, startDate: day(90), endDate: day(92), reason: "Few joiners" }, NOW);
const toFund = (x: X, s: DbState) => respondToDateChange(s, { bookingId: x.id, travelerId: x.ben, accept: false, choice: "fund" }, NOW);
const ask = (x: X, s: DbState) => requestRefund(s, { bookingId: x.id, travelerId: x.ben, reason: "Cannot go" }, NOW);
const status = (x: X, s: DbState) => s.bookings.find((b) => b.id === x.id)!.status;

describe("money is never paid out twice", () => {
  it("refuses a travel fund while a refund is open", () => {
    const x = setup();
    expect(() => toFund(x, move(x, ask(x, x.s)))).toThrow(/refund is already open/i);
  });

  it("refuses a report refund of money that went into a travel fund, even once spent", () => {
    const x = setup();
    const funded = toFund(x, move(x, x.s));
    funded.travelFunds![0].amount = 0;
    const s = createReport(funded, { reporterId: x.ben, bookingId: x.id, reason: "The organizer moved it unfairly." }, NOW);
    expect(() => resolveReport(s, { adminId: x.admin, reportId: s.reports[0].id, resolution: "Upheld.", outcome: "refund" }, NOW)).toThrow(/left to refund/i);
  });
});

describe("a trip that ended unpaid or unchecked", () => {
  it("is cancelled for the unpaid balance even when nobody noticed before the trip, and the down payment is kept", () => {
    const x = setup("down_plus_balance", 500);
    const s = reconcile(x.s, AFTER_TRIP);
    expect(status(x, s)).toBe("cancelled");
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });

  it("lets a balance receipt be verified after the trip, then completes", () => {
    const x = setup("down_plus_balance", 500);
    const waiting = send(x, x.s);
    const s = verify(x, reconcile(waiting, AFTER_TRIP), 1500, AFTER_TRIP);
    expect(status(x, reconcile(s, AFTER_TRIP))).toBe("completed");
  });
});

describe("refunds the rules promise", () => {
  it("can't be rejected once the system opens them", () => {
    const x = setup();
    const s = cancelDeparture(x.s, { packageId: "pk_fix", organizerId: x.org, reason: "Boat" }, NOW);
    const id = s.refunds.find((r) => r.bookingId === x.id)!.id;
    expect(() => rejectRefund(s, { refundId: id, actorId: x.admin, reason: "No" }, NOW)).toThrow(/can't be rejected/i);
  });

  it("including a request the traveler had already made", () => {
    const x = setup();
    const s = cancelDeparture(ask(x, x.s), { packageId: "pk_fix", organizerId: x.org, reason: "Boat" }, NOW);
    const id = s.refunds.find((r) => r.bookingId === x.id)!.id;
    expect(() => rejectRefund(s, { refundId: id, actorId: x.admin, reason: "No" }, NOW)).toThrow(/can't be rejected/i);
    expect(() => approveRefund(s, { refundId: id, actorId: x.admin }, NOW)).not.toThrow();
  });
});
