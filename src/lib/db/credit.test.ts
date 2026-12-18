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
import { adminRefundWork, organizerRefunds } from "./organizer-selectors";
import { moneySummary } from "./planning";
import { paymentsByMonth } from "./reporting";
import { creditBalance, creditPreview, heldAmount, manilaDate, slotsLeft } from "./rules";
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

describe("review findings", () => {
  const price = (s: DbState, id: string, value: number, fee?: number) => {
    const c = s.packages.find((p) => p.id === id)!.content;
    c.pricePerSeat = value;
    c.processingFeePercent = fee;
    return s;
  };
  const collected = (s: DbState, org: string) => moneySummary(s, org).collected;

  it("counts each peso once across two organizers", () => {
    const s0 = price(price(world(), "pk_a", 5000), "pk_b", 4500);
    const [baseA, baseB] = [collected(s0, "u_org1"), collected(s0, "u_org2")];
    const month = (s: DbState, org: string) => paymentsByMonth(s, NOW, org).at(-1)!.value;
    const [monthA, monthB] = [month(s0, "u_org1"), month(s0, "u_org2")];
    const r = book(s0, "pk_a");
    let s = pay(r.state, r.bookingId, 5000);
    s = cancelForCredit(s, { bookingId: r.bookingId, travelerId: BEN }, NOW);
    s = book(s, "pk_b").state;
    expect(collected(s, "u_org1") - baseA).toBe(500);
    expect(collected(s, "u_org2") - baseB).toBe(4500);
    expect(month(s, "u_org1") - monthA).toBe(500);
    expect(month(s, "u_org2") - monthB).toBe(4500);
  });

  it("lists a refund taken as credit as closed", () => {
    const r = book(world(), "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    s = cancelDeparture(s, { packageId: "pk_a", organizerId: "u_org1", reason: "Typhoon" }, NOW);
    const id = s.refunds.find((x) => x.bookingId === r.bookingId)!.id;
    s = takeAsCredit(s, { refundId: id, travelerId: BEN }, NOW);
    expect(organizerRefunds(s, "u_org1").closed.map((x) => x.refund.id)).toContain(id);
  });

  it("previews exactly the credit that is issued", () => {
    const r = book(world(), "pk_a");
    const s = pay(r.state, r.bookingId, 3000);
    const b = s.bookings.find((x) => x.id === r.bookingId)!;
    const c = s.packages.find((p) => p.id === "pk_a")!.content;
    expect(creditPreview(b, c, s.payments, s.refunds, s.credits)).toEqual({ paid: 3000, percent: 10, credit: 2700 });
    // Money already sent back is not counted twice.
    const sent = { id: "rf_x", bookingId: b.id, amount: 1000, reason: "extra", origin: "admin" as const, status: "recorded" as const, requestedAt: NOW.toISOString() };
    const withSent = { ...s, refunds: [...s.refunds, sent] };
    expect(creditPreview(b, c, s.payments, withSent.refunds, s.credits).credit).toBe(1800);
    expect(cancelForCredit(withSent, { bookingId: b.id, travelerId: BEN }, NOW).credits.at(-1)!.total).toBe(1800);
  });

  it("refuses to cancel for zero credit", () => {
    const r = book(price(world(), "pk_a", 3000, 100), "pk_a");
    const s = pay(r.state, r.bookingId, 3000);
    expect(() => cancelForCredit(s, { bookingId: r.bookingId, travelerId: BEN }, NOW)).toThrow(/no credit/i);
  });

  it("gives credit returned after its expiry at least 7 more days", () => {
    const { s } = cancelled();
    const r = book(price(s, "pk_b", 4000), "pk_b");
    const later = { ...r.state, credits: r.state.credits.map((c) => ({ ...c, expiresOn: day(-1) })) };
    const back = actions.cancelBooking(later, { bookingId: r.bookingId, travelerId: BEN }, NOW);
    expect(back.credits[0]).toMatchObject({ amount: 2700, expiresOn: day(7) });
  });

  it("leaves refunds waiting on the traveler's GCash number out of the admin badge", () => {
    const r = book(world(), "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    const before = adminRefundWork(s).count;
    s = cancelDeparture(s, { packageId: "pk_a", organizerId: "u_org1", reason: "Typhoon" }, NOW);
    s.bookings.find((x) => x.id === r.bookingId)!.refundGcash = undefined;
    expect(adminRefundWork(s).count).toBe(before);
    s = setRefundGcash(s, { bookingId: r.bookingId, travelerId: BEN, gcash: "09171234567" }, NOW);
    expect(adminRefundWork(s).count).toBe(before + 1);
  });

  it("lets a traveler whose credit would be zero give up the seat", () => {
    const r = book(price(world(), "pk_a", 3000, 100), "pk_a");
    const s = pay(r.state, r.bookingId, 3000);
    const input = { bookingId: r.bookingId, travelerId: BEN };
    expect(actions.seatReleaseRefusal(s, input, NOW)).toBeNull();
    expect(actions.releaseSeat(s, input, NOW).bookings.find((b) => b.id === r.bookingId)).toMatchObject({ status: "cancelled", seatsKept: true });
  });

  it("counts a test QR refund without a GCash number, which the admin can send through PayMongo", () => {
    const r = book(world(), "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    const before = adminRefundWork(s).count;
    s = cancelDeparture(s, { packageId: "pk_a", organizerId: "u_org1", reason: "Typhoon" }, NOW);
    s.bookings.find((x) => x.id === r.bookingId)!.refundGcash = undefined;
    const refundId = s.refunds.find((x) => x.bookingId === r.bookingId)!.id;
    const input = { refundId, actorId: ADMIN, reference: "TEST-REFUND-1", payMongo: true };
    expect(() => recordRefund(s, input, NOW)).toThrow(/GCash/);
    Object.assign(s.payments.find((p) => p.bookingId === r.bookingId)!, { method: "qr", intentId: "pi_1", test: true });
    expect(adminRefundWork(s).count).toBe(before + 1);
    expect(recordRefund(s, input, NOW).refunds.find((x) => x.id === refundId)!.status).toBe("recorded");
    const organizer = { ...input, actorId: "u_org1" };
    expect(() => recordRefund(s, organizer, NOW)).toThrow(/Lakbay still holds/);
    const released = structuredClone(s);
    released.bookings.find((x) => x.id === r.bookingId)!.release = { at: NOW.toISOString(), amount: 2700, cut: 300 };
    const done = recordRefund(released, organizer, NOW);
    expect(done.refunds.find((x) => x.id === refundId)?.status).toBe("recorded");
    expect(done.notifications.some((n) => n.title === "Refund simulated")).toBe(true);
    expect(() => recordRefund(done, organizer, NOW)).toThrow(/already sent/);
    released.payments.find((p) => p.bookingId === r.bookingId)!.test = false;
    expect(() => recordRefund(released, organizer, NOW)).toThrow(/GCash/);
    // Live QR refunds are off, so that one waits for a number.
    s.payments.find((p) => p.bookingId === r.bookingId)!.test = false;
    expect(adminRefundWork(s).count).toBe(before);
  });

  it("charts returned and re-spent credit once", () => {
    const { s: s0 } = cancelled();
    const month = (s: DbState) => paymentsByMonth(s, NOW).at(-1)!.value;
    const base = month(s0);
    const r = book(s0, "pk_b");
    // A recorded refund that hands its credit part back: the 2,000 can then be spent again.
    const credit = r.state.credits.at(-1)!;
    const s: DbState = {
      ...r.state,
      credits: r.state.credits.map((c) => (c.id === credit.id ? { ...c, amount: c.amount + 2000 } : c)),
      refunds: [...r.state.refunds, { id: "rf_back", bookingId: r.bookingId, amount: 0, fundCredit: 2000, reason: "x", origin: "admin", status: "recorded", requestedAt: NOW.toISOString() }],
    };
    expect(month(s)).toBe(base);
    expect(month(book({ ...s, bookings: s.bookings.map((b) => (b.id === r.bookingId ? { ...b, status: "cancelled" as const } : b)) }, "pk_c").state)).toBe(base + 1000);
  });
});
