import { describe, expect, it } from "vitest";
import { reconcile, rebookBooking, rebookCarry, rebookQuote, rebookRefusal, rebookTargets, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import type { RequestBookingInput } from "./actions";
import { creditBalance, manilaDate, slotsLeft, verifiedPaid } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const DAY = 86_400_000;
const at = (n: number) => new Date(NOW.getTime() + n * DAY);
const day = (n: number) => manilaDate(at(n));
const BEN = "u_ben";
const ADMIN = "u_admin";

/** pk_a is Ben's trip (day 60). pk_a2, pk_a3 are the same organizer's same trip on other dates; pk_other is another organizer's with the same name. */
function world(): DbState {
  const s = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const make = (id: string, organizerId: string, name: string, price: number, start: number, extra: Partial<(typeof src)["content"]> = {}) => {
    const pkg = { ...structuredClone(src), id, organizerId, status: "published" as const };
    pkg.content = {
      ...pkg.content,
      name,
      startDate: day(start),
      endDate: day(start + 2),
      balanceDueDate: day(start - 30),
      pricePerSeat: price,
      downPaymentPerSeat: 500,
      totalSlots: 10,
      minSlots: undefined,
      refundable: true,
      refundDaysBefore: 14,
      processingFeePercent: undefined,
      childPricePerSeat: undefined,
      infantPricePerSeat: undefined,
      ...extra,
    };
    s.packages.push(pkg);
  };
  make("pk_a", "u_org1", "Coron weekend", 3000, 60);
  make("pk_a2", "u_org1", "Coron weekend", 3500, 90);
  make("pk_a3", "u_org1", "Coron weekend", 3000, 120);
  make("pk_cheap", "u_org1", "Coron weekend", 2500, 100);
  make("pk_other", "u_org2", "Coron weekend", 3000, 90);
  make("pk_diff", "u_org1", "Another trip", 3000, 90);
  s.bookings = s.bookings.filter((b) => b.travelerId !== BEN);
  return s;
}

const book = (s: DbState, packageId: string, extra: Partial<RequestBookingInput> = {}, now = NOW) =>
  requestBooking(s, { packageId, travelerId: BEN, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true, ...extra }, now);

let ref = 0;
function pay(s: DbState, bookingId: string, amount: number, now = NOW): DbState {
  ref += 1;
  s = submitReceipt(s, { bookingId, travelerId: BEN, method: "gcash", referenceNumber: `RB${ref}`, receiptName: "r.png", receiptData: null }, now);
  return verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: ADMIN, amountReceived: amount }, now);
}

/** Ben paid ₱3,000 in full for pk_a. */
function paid() {
  const r = book(world(), "pk_a");
  return { s: pay(r.state, r.bookingId, 3000), a: r.bookingId };
}

const move = (s: DbState, bookingId: string, toPackageId: string, now = NOW) => rebookBooking(s, { bookingId, travelerId: BEN, toPackageId }, now);

describe("rebooking a paid booking", () => {
  it("moves the money for free the first time and asks for the difference when the new trip costs more", () => {
    const { s, a } = paid();
    const r = move(s, a, "pk_a2");
    const old = r.state.bookings.find((b) => b.id === a)!;
    const next = r.state.bookings.find((b) => b.id === r.bookingId)!;
    expect(old).toMatchObject({ status: "cancelled", cancelKind: "rebook", rebookedTo: next.id });
    expect(next).toMatchObject({ packageId: "pk_a2", rebookedFrom: a, status: "awaiting_payment", travelerNames: ["Ben Lim"] });
    // ₱3,000 went across with no fee; ₱500 is left to pay.
    expect(verifiedPaid(r.state.payments, next.id)).toBe(3000);
    expect(creditBalance(r.state, BEN, NOW)).toBe(0);
    expect(next.holdExpiresAt).not.toBeNull();
    expect(r.state.notifications.some((n) => n.userId === BEN && n.title === "Booking moved" && /500/.test(n.body))).toBe(true);
  });

  it("opens the old seats for others", () => {
    const { s, a } = paid();
    const r = move(s, a, "pk_a2");
    expect(slotsLeft(r.state.packages.find((p) => p.id === "pk_a")!, r.state.bookings, r.state.payments)).toBe(10);
  });

  it("confirms at once and keeps the difference as credit when the new trip costs less", () => {
    const { s, a } = paid();
    const r = move(s, a, "pk_cheap");
    const next = r.state.bookings.find((b) => b.id === r.bookingId)!;
    expect(next.status).toBe("confirmed");
    expect(verifiedPaid(r.state.payments, next.id)).toBe(2500);
    expect(creditBalance(r.state, BEN, NOW)).toBe(500);
    expect(r.state.notifications.some((n) => n.userId === BEN && n.title === "Your e-ticket")).toBe(false);
  });

  it("carries the processing fee on a second move, never on the first", () => {
    const { s, a } = paid();
    expect(rebookCarry(s, a)).toMatchObject({ held: 3000, percent: 0, carry: 3000 });
    const r = move(s, a, "pk_a3");
    const next = r.state.bookings.find((b) => b.id === r.bookingId)!;
    expect(next.status).toBe("confirmed");
    expect(rebookCarry(r.state, next.id)).toMatchObject({ held: 3000, percent: 10, carry: 2700 });
    const again = move(r.state, next.id, "pk_a2");
    expect(verifiedPaid(again.state.payments, again.bookingId)).toBe(2700);
  });

  it("keeps a down payment plan when the new departure allows it", () => {
    const r = book(world(), "pk_a", { plan: "down_plus_balance" });
    const s = pay(r.state, r.bookingId, 500);
    const moved = move(s, r.bookingId, "pk_a3");
    const next = moved.state.bookings.find((b) => b.id === moved.bookingId)!;
    expect(next).toMatchObject({ plan: "down_plus_balance", status: "confirmed" });
    expect(next.balanceDueDate).toBe(day(90));
  });

  it("works on a non-refundable trip inside the window, and closes with the refund window", () => {
    const w = world();
    w.packages.find((p) => p.id === "pk_a")!.content.refundable = false;
    const r = book(w, "pk_a");
    const s = pay(r.state, r.bookingId, 3000);
    expect(rebookRefusal(s, { bookingId: r.bookingId, travelerId: BEN }, NOW)).toBeNull();
    expect(rebookRefusal(s, { bookingId: r.bookingId, travelerId: BEN }, at(50))).toMatch(/closed/i);
    expect(() => move(s, r.bookingId, "pk_a2", at(50))).toThrow(/closed/i);
  });
});

describe("where a booking can move", () => {
  it("lists only the same organizer's same trip that is open, ahead and has room, soonest first", () => {
    const { s, a } = paid();
    expect(rebookTargets(s, a, NOW).map((p) => p.id)).toEqual(["pk_a2", "pk_cheap", "pk_a3"]);
  });

  it("leaves out a departure that is full, not published, or already booked by this traveler", () => {
    const w = world();
    w.packages.find((p) => p.id === "pk_a2")!.content.totalSlots = 0;
    w.packages.find((p) => p.id === "pk_cheap")!.status = "draft";
    const r = book(w, "pk_a");
    let s = pay(r.state, r.bookingId, 3000);
    s = book(s, "pk_a3").state;
    expect(rebookTargets(s, r.bookingId, NOW)).toEqual([]);
    expect(rebookRefusal(s, { bookingId: r.bookingId, travelerId: BEN }, NOW)).toMatch(/no other open departure/i);
  });

  it("refuses a departure that is not on the list", () => {
    const { s, a } = paid();
    expect(() => move(s, a, "pk_other")).toThrow(/not open/i);
    expect(() => move(s, a, "pk_diff")).toThrow(/not open/i);
    expect(() => move(s, a, "pk_a")).toThrow(/not open/i);
  });

  it("refuses an unpaid booking, someone else's booking, and a booking already moved", () => {
    const r = book(world(), "pk_a");
    expect(rebookRefusal(r.state, { bookingId: r.bookingId, travelerId: BEN }, NOW)).toMatch(/confirmed/i);
    const { s, a } = paid();
    expect(rebookRefusal(s, { bookingId: a, travelerId: "u_someone" }, NOW)).toMatch(/not your/i);
    const moved = move(s, a, "pk_a2");
    expect(rebookRefusal(moved.state, { bookingId: a, travelerId: BEN }, NOW)).toMatch(/confirmed/i);
  });

  it("changes nothing when the move is refused", () => {
    const { s, a } = paid();
    const before = JSON.stringify(s);
    expect(() => move(s, a, "pk_other")).toThrow();
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("what a move would come to", () => {
  it("quotes the difference to pay, or the credit left over", () => {
    const { s, a } = paid();
    expect(rebookQuote(s, a, "pk_a2", NOW)).toMatchObject({ plan: "full", total: 3500, carry: 3000, toPay: 500, creditLeft: 0 });
    expect(rebookQuote(s, a, "pk_cheap", NOW)).toMatchObject({ total: 2500, toPay: 0, creditLeft: 500 });
  });

  it("matches what the move then does", () => {
    const { s, a } = paid();
    const q = rebookQuote(s, a, "pk_a2", NOW)!;
    const r = move(s, a, "pk_a2");
    expect(verifiedPaid(r.state.payments, r.bookingId)).toBe(q.carry);
  });
});

describe("a move whose difference is never paid", () => {
  it("puts the traveler back on the first date, paid with the same credit", () => {
    const { s, a } = paid();
    const r = move(s, a, "pk_a2");
    const later = reconcile(r.state, at(2));
    expect(later.bookings.find((b) => b.id === r.bookingId)!.status).toBe("expired");
    const back = later.bookings.find((b) => b.rebookedFrom === undefined && b.travelerId === BEN && b.packageId === "pk_a" && b.status === "confirmed");
    expect(back).toBeDefined();
    expect(verifiedPaid(later.payments, back!.id)).toBe(3000);
    expect(creditBalance(later, BEN, at(2))).toBe(0);
    expect(later.notifications.some((n) => n.userId === BEN && n.title === "Back on your first date")).toBe(true);
    expect(later.notifications.some((n) => n.userId === BEN && n.title === "Your e-ticket")).toBe(false);
  });

  it("leaves the money as credit when the first date filled up meanwhile", () => {
    const { s, a } = paid();
    const r = move(s, a, "pk_a2");
    const pkg = r.state.packages.find((p) => p.id === "pk_a")!;
    pkg.content.totalSlots = 0;
    const later = reconcile(r.state, at(2));
    expect(later.bookings.some((b) => b.packageId === "pk_a" && b.status === "confirmed")).toBe(false);
    expect(creditBalance(later, BEN, at(2))).toBe(3000);
  });
});
