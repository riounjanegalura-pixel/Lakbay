import { describe, expect, it } from "vitest";
import {
  cancelBooking,
  cancelDeparture,
  cancelForCredit,
  reconcile,
  recordRefund,
  releasePayout,
  requestBooking,
  respondToDateChange,
  rescheduleDeparture,
  setRefundGcash,
  submitReceipt,
  takeAsCredit,
  verifyReceipt,
} from "./actions";
import * as actions from "./actions";
import { migrate } from "./migrate";
import { creditBalance, heldAmount, manilaDate, slotsLeft } from "./rules";
import { DB_VERSION, createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const DAY = 86_400_000;
const at = (n: number) => new Date(NOW.getTime() + n * DAY);
const day = (n: number) => manilaDate(at(n));
const BEN = "u_ben";
const ADMIN = "u_admin";

/** Two refundable trips by different organizers: pk_a (₱3,000, org1) and pk_b (₱2,000, org2). */
function world(): DbState {
  const s = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const make = (id: string, organizerId: string, price: number, start: number) => {
    const pkg = { ...structuredClone(src), id, organizerId, status: "published" as const };
    pkg.content = { ...pkg.content, startDate: day(start), endDate: day(start + 2), balanceDueDate: day(start - 30), pricePerSeat: price, downPaymentPerSeat: 500, totalSlots: 10, minSlots: undefined, refundable: true, refundDaysBefore: 14, processingFeePercent: undefined, childPricePerSeat: undefined, infantPricePerSeat: undefined };
    s.packages.push(pkg);
  };
  make("pk_a", "u_org1", 3000, 60);
  make("pk_b", "u_org2", 2000, 120);
  make("pk_c", "u_org3", 1000, 150);
  s.bookings = s.bookings.filter((b) => b.travelerId !== BEN);
  return s;
}

const book = (s: DbState, packageId: string, extra: Partial<actions.RequestBookingInput> = {}, now = NOW) =>
  requestBooking(s, { packageId, travelerId: BEN, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true, ...extra }, now);

let ref = 0;
function pay(s: DbState, bookingId: string, amount: number, now = NOW): DbState {
  ref += 1;
  s = submitReceipt(s, { bookingId, travelerId: BEN, method: "gcash", referenceNumber: `CR${ref}`, receiptName: "r.png", receiptData: null }, now);
  return verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: ADMIN, amountReceived: amount }, now);
}

/** Ben paid ₱3,000 for pk_a and cancelled for credit. */
function cancelled() {
  const r = book(world(), "pk_a");
  let s = pay(r.state, r.bookingId, 3000);
  s = cancelForCredit(s, { bookingId: r.bookingId, travelerId: BEN, reason: "Can't go" }, NOW);
  return { s, a: r.bookingId };
}

describe("cancelling a paid booking for Lakbay credit", () => {
  it("gives paid minus the 10% fee as credit at once, frees the seats, and keeps the fee held", () => {
    const { s, a } = cancelled();
    const b = s.bookings.find((x) => x.id === a)!;
    expect(b.status).toBe("cancelled");
    expect(b.seatsKept).toBeFalsy();
    expect(s.credits).toMatchObject([{ travelerId: BEN, total: 2700, amount: 2700, sourceBookingId: a, expiresOn: day(365) }]);
    expect(creditBalance(s, BEN, NOW)).toBe(2700);
    expect(slotsLeft(s.packages.find((p) => p.id === "pk_a")!, s.bookings, s.payments)).toBe(10);
    expect(heldAmount(a, s.payments, s.refunds, s.credits)).toBe(300);
    expect(s.refunds.filter((r) => r.bookingId === a)).toEqual([]);
  });

  it("is refused outside the refund window", () => {
    const r = book(world(), "pk_a");
    const s = pay(r.state, r.bookingId, 3000);
    expect(() => cancelForCredit(s, { bookingId: r.bookingId, travelerId: BEN }, at(50))).toThrow(/window/i);
  });

  it("the four refund actions are gone", () => {
    for (const name of ["requestRefund", "approveRefund", "rejectRefund", "withdrawRefund"]) expect((actions as Record<string, unknown>)[name]).toBeUndefined();
  });
});

describe("spending credit", () => {
  it("pays another organizer's trip, oldest credit first, and the leftover stays", () => {
    const { s: s0 } = cancelled();
    // A second, newer credit.
    const s1: DbState = { ...s0, credits: [...s0.credits, { id: "cr_new", travelerId: BEN, total: 500, amount: 500, issuedAt: at(1).toISOString(), expiresOn: day(366), sourceBookingId: "bk_x" }] };
    const r = book(s1, "pk_b");
    const b = r.state.bookings.find((x) => x.id === r.bookingId)!;
    expect(b.status).toBe("confirmed");
    const old = r.state.credits.find((c) => c.sourceBookingId !== "bk_x")!;
    expect(old.amount).toBe(700);
    expect(r.state.credits.find((c) => c.id === "cr_new")!.amount).toBe(500);
    expect(creditBalance(r.state, BEN, NOW)).toBe(1200);
  });

  it("is not used when the traveler unticks it", () => {
    const { s } = cancelled();
    const r = book(s, "pk_b", { useCredit: false });
    expect(r.state.bookings.find((x) => x.id === r.bookingId)!.status).toBe("awaiting_payment");
    expect(creditBalance(r.state, BEN, NOW)).toBe(2700);
  });

  it("comes back when the booking lapses unpaid", () => {
    const { s } = cancelled();
    const r = book(s, "pk_c", { travelerNames: ["Ben Lim", "Ana Lim", "Cy Lim"], travelerBirthdates: ["1995-04-12", "1990-01-01", "1991-01-01"] });
    const big = r.state;
    const later = reconcile(big, at(2));
    expect(later.bookings.find((b) => b.id === r.bookingId)!.status).toBe("expired");
    expect(creditBalance(later, BEN, at(2))).toBe(2700);
  });

  it("a booking part-paid with credit can be cancelled by the traveler, and the credit comes back", () => {
    const { s } = cancelled();
    const r = book(s, "pk_c", { travelerNames: ["Ben Lim", "Ana Lim", "Cy Lim"], travelerBirthdates: ["1995-04-12", "1990-01-01", "1991-01-01"] });
    expect(r.state.bookings.find((b) => b.id === r.bookingId)!.status).toBe("awaiting_payment");
    expect(creditBalance(r.state, BEN, NOW)).toBe(0);
    const after = cancelBooking(r.state, { bookingId: r.bookingId, travelerId: BEN }, NOW);
    expect(after.bookings.find((b) => b.id === r.bookingId)!.status).toBe("cancelled");
    expect(creditBalance(after, BEN, NOW)).toBe(2700);
  });

  it("expired credit is not spendable", () => {
    const { s } = cancelled();
    expect(creditBalance(s, BEN, at(366))).toBe(0);
    const r = book(s, "pk_b", {}, at(5));
    const late = book({ ...s, credits: s.credits.map((c) => ({ ...c, expiresOn: day(-1) })) }, "pk_b");
    expect(r.state.bookings.find((b) => b.id === r.bookingId)!.status).toBe("confirmed");
    expect(late.state.bookings.find((b) => b.id === late.bookingId)!.status).toBe("awaiting_payment");
  });

  it("releasing both bookings never releases more than was paid in", () => {
    const { s: s0, a } = cancelled();
    const r = book(s0, "pk_b");
    let s = r.state;
    s = releasePayout(s, { adminId: ADMIN, bookingId: a }, at(59));
    s = releasePayout(s, { adminId: ADMIN, bookingId: r.bookingId }, at(119));
    const released = s.bookings.reduce((n, b) => n + (b.release ? b.release.amount + b.release.cut : 0), 0);
    expect(released).toBe(300 + 2000);
    expect(released + creditBalance(s, BEN, at(119))).toBe(3000);
  });
});

describe("when the organizer or Lakbay cancels", () => {
  function orgCancelled() {
    const r = book(world(), "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    s = cancelDeparture(s, { packageId: "pk_a", organizerId: "u_org1", reason: "Typhoon" }, NOW);
    return { s, a: r.bookingId, rf: s.refunds.find((x) => x.bookingId === r.bookingId)! };
  }

  it("owes everything back as a mandatory cash refund with no approval step", () => {
    const { rf } = orgCancelled();
    expect(rf).toMatchObject({ amount: 3000, status: "approved", mandatory: true });
  });

  it("takeAsCredit gives the full amount with no fee and leaves no cash refund open", () => {
    const { s, a, rf } = orgCancelled();
    const t = takeAsCredit(s, { refundId: rf.id, travelerId: BEN }, NOW);
    expect(t.credits).toMatchObject([{ total: 3000, amount: 3000, sourceBookingId: a }]);
    expect(t.refunds.filter((x) => x.bookingId === a && (x.status === "approved" || x.status === "requested" || x.status === "organizer_approved"))).toEqual([]);
    expect(heldAmount(a, t.payments, t.refunds, t.credits)).toBe(0);
    expect(() => takeAsCredit(t, { refundId: rf.id, travelerId: BEN }, NOW)).toThrow();
  });

  it("takeAsCredit is refused once the money was released or the refund sent", () => {
    const { s, rf } = orgCancelled();
    const released: DbState = { ...s, bookings: s.bookings.map((b) => (b.id === rf.bookingId ? { ...b, release: { at: NOW.toISOString(), amount: 2700, cut: 300 } } : b)) };
    expect(() => takeAsCredit(released, { refundId: rf.id, travelerId: BEN }, NOW)).toThrow(/released/i);
    const withNumber = setRefundGcash(s, { bookingId: rf.bookingId, travelerId: BEN, gcash: "0917 123 4567" }, NOW);
    const sent = recordRefund(withNumber, { refundId: rf.id, actorId: ADMIN, reference: "GC1" }, NOW);
    expect(() => takeAsCredit(sent, { refundId: rf.id, travelerId: BEN }, NOW)).toThrow();
  });

  it("cash needs the GCash number before it is sent", () => {
    const { s, rf } = orgCancelled();
    expect(() => recordRefund(s, { refundId: rf.id, actorId: ADMIN, reference: "GC1" }, NOW)).toThrow(/GCash/);
    expect(() => setRefundGcash(s, { bookingId: rf.bookingId, travelerId: BEN, gcash: "12" }, NOW)).toThrow(/GCash/);
  });

  it("declining new dates offers credit with no fee", () => {
    const r = book(world(), "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    s = rescheduleDeparture(s, { packageId: "pk_a", organizerId: "u_org1", startDate: day(70), endDate: day(72), reason: "Weather" }, NOW);
    s = respondToDateChange(s, { bookingId: r.bookingId, travelerId: BEN, accept: false, choice: "credit" }, NOW);
    expect(creditBalance(s, BEN, NOW)).toBe(3000);
    expect(s.refunds.filter((x) => x.bookingId === r.bookingId && x.status === "approved")).toEqual([]);
  });
});

describe("migration to version 8", () => {
  it("turns travel funds into credits and open refunds into approved mandatory ones", () => {
    const s = world();
    const old = {
      ...s,
      version: 7,
      credits: undefined,
      travelFunds: [{ id: "tf_1", travelerId: BEN, organizerId: "u_org1", total: 1500, amount: 1200, expiresOn: day(200), sourceBookingId: "bk_old" }],
      refunds: [
        { id: "rf_1", bookingId: "bk_1", amount: 900, fundCredit: 100, reason: "x", origin: "traveler", status: "requested", requestedAt: NOW.toISOString() },
        { id: "rf_2", bookingId: "bk_2", amount: 500, reason: "y", origin: "organizer", status: "organizer_approved", mandatory: true, requestedAt: NOW.toISOString() },
        { id: "rf_3", bookingId: "bk_3", amount: 400, reason: "z", origin: "traveler", status: "recorded", requestedAt: NOW.toISOString() },
      ],
    };
    const m = migrate(old)!;
    expect(m.version).toBe(DB_VERSION);
    expect(DB_VERSION).toBe(8);
    expect((m as unknown as { travelFunds?: unknown }).travelFunds).toBeUndefined();
    expect(m.credits).toEqual([{ id: "tf_1", travelerId: BEN, total: 1500, amount: 1200, issuedAt: expect.any(String), expiresOn: day(200), sourceBookingId: "bk_old" }]);
    expect(m.refunds.map((r) => [r.status, r.amount, r.fundCredit ?? 0, !!r.mandatory])).toEqual([
      ["approved", 900, 100, true],
      ["approved", 500, 0, true],
      ["recorded", 400, 0, false],
    ]);
  });
});
