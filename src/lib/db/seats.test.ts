import { describe, expect, it } from "vitest";
import * as A from "./actions";
import { holdsSeats, slotsLeft, slotsTaken } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { Booking, DbState, Payment } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

/** A fresh 3-seat trip with no bookings yet. Ana and Ben each book 2 seats. */
function setup() {
  const s = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const pkg = { ...structuredClone(src), id: "pk_small" };
  pkg.content = { ...pkg.content, totalSlots: 3 };
  s.packages.push(pkg);
  const book = (st: DbState, travelerId: string, names: string[]) =>
    A.requestBooking(st, { packageId: pkg.id, travelerId, travelerNames: names, travelerBirthdates: names.map(() => "1990-01-01"), plan: "full", acknowledgedCloseTrips: true }, NOW);
  const a = book(s, "u_ana", ["Ana Reyes", "Joy Reyes"]);
  const b = book(a.state, "u_ben", ["Ben Lim", "Bea Lim"]);
  return { s: b.state, pkgId: pkg.id, ana: a.bookingId, ben: b.bookingId };
}
type X = ReturnType<typeof setup>;
const left = (s: DbState, x: X) => slotsLeft(s.packages.find((p) => p.id === x.pkgId)!, s.bookings, s.payments);
const receipt = (s: DbState, bookingId: string, travelerId: string, ref: string) =>
  A.submitReceipt(s, { bookingId, travelerId, method: "gcash", referenceNumber: ref, receiptName: "r.png", receiptData: null }, NOW);
const qr = (s: DbState, bookingId: string, travelerId: string, intentId = "pi_1") =>
  A.startQrPayment(s, { bookingId, travelerId, intentId, image: "data:image/png;base64,AA==" }, NOW);

describe("seats are taken only once money is in", () => {
  it("a new booking waits for payment and takes no seat", () => {
    const x = setup();
    expect(x.s.bookings.find((b) => b.id === x.ana)!.status).toBe("awaiting_payment");
    expect(x.s.bookings.find((b) => b.id === x.ana)!.holdExpiresAt).toBe(later(24).toISOString());
    expect(left(x.s, x)).toBe(3);
  });

  it("a submitted receipt takes the booking's seats", () => {
    const x = setup();
    const s = receipt(x.s, x.ana, "u_ana", "R1");
    expect(left(s, x)).toBe(1);
    expect(slotsTaken(s.bookings, s.payments, x.pkgId)).toBe(2);
  });

  it("a rejected receipt with nothing verified frees the seats", () => {
    const x = setup();
    let s = receipt(x.s, x.ana, "u_ana", "R1");
    s = A.rejectReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: "u_admin", reason: "Blurry" }, NOW);
    expect(left(s, x)).toBe(3);
  });

  it("records a receipt sent after the trip filled, closes the booking and takes no seat", () => {
    const x = setup();
    let s = receipt(x.s, x.ana, "u_ana", "R1");
    s = receipt(s, x.ben, "u_ben", "R2");
    const ben = s.bookings.find((b) => b.id === x.ben)!;
    expect(s.payments.at(-1)).toMatchObject({ bookingId: x.ben, status: "submitted", referenceNumber: "R2" });
    expect(ben).toMatchObject({ status: "cancelled", cancelKind: "full", holdExpiresAt: null });
    expect(holdsSeats(ben, s.payments)).toBe(false);
    expect(left(s, x)).toBe(1);
    expect(s.notifications.find((n) => n.userId === "u_ben")!.body).toMatch(/refund/i);
    expect(s.notifications.some((n) => n.userId === "u_admin" && n.title === "Receipt to check")).toBe(true);
  });

  it("verifying that receipt refunds all of it, once, and still takes no seat", () => {
    const x = setup();
    let s = receipt(x.s, x.ana, "u_ana", "R1");
    s = receipt(s, x.ben, "u_ben", "R2");
    const pay = s.payments.at(-1)!;
    s = A.verifyReceipt(s, { paymentId: pay.id, adminId: "u_admin", amountReceived: pay.amount }, NOW);
    expect(s.refunds.filter((r) => r.bookingId === x.ben)).toMatchObject([{ amount: pay.amount, mandatory: true }]);
    expect(left(s, x)).toBe(1);
    expect(() => receipt(s, x.ben, "u_ben", "R3")).toThrow();
  });

  it("rejecting that receipt leaves the booking closed with nothing owed, and points the traveler to the booking", () => {
    const x = setup();
    let s = receipt(x.s, x.ana, "u_ana", "R1");
    s = receipt(s, x.ben, "u_ben", "R2");
    const pay = s.payments.at(-1)!;
    s = A.rejectReceipt(s, { paymentId: pay.id, adminId: "u_admin", reason: "Not our account" }, NOW);
    expect(s.bookings.find((b) => b.id === x.ben)!.status).toBe("cancelled");
    expect(s.refunds.filter((r) => r.bookingId === x.ben)).toEqual([]);
    expect(s.notifications.find((n) => n.userId === "u_ben")!.href).toBe(`/bookings/${x.ben}`);
    expect(left(s, x)).toBe(1);
    // If the money did arrive after all, Lakbay can still send it back.
    s = A.refundRejectedPayment(s, { paymentId: pay.id, adminId: "u_admin", reference: "GC-9" }, NOW);
    expect(s.refunds.filter((r) => r.bookingId === x.ben)).toHaveLength(1);
  });

  it("tells the traveler the trip is full instead of asking for payment", () => {
    const x = setup();
    const s = receipt(x.s, x.ana, "u_ana", "R1");
    const v = bookingView(s, x.ben)!;
    expect(v.seatRoom).toBe(1);
    expect(v.nextAction.kind).toBe("trip_full");
    expect(v.nextAction.label).toMatch(/only 1 slot left/i);
    expect(bookingView(s, x.ana)!.seatRoom).toBeNull();
  });

  it("refuses a QR code when the trip no longer has room for the booking", () => {
    const x = setup();
    const s = receipt(x.s, x.ana, "u_ana", "R1");
    expect(() => qr(s, x.ben, "u_ben")).toThrow(/slot|full/i);
  });

  it("a booking already holding its seats can still pay the rest", () => {
    const x = setup();
    let s = receipt(x.s, x.ana, "u_ana", "R1");
    s = A.verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: "u_admin", amountReceived: 1000 }, NOW);
    const cara = A.requestBooking(s, { packageId: x.pkgId, travelerId: "u_cara", travelerNames: ["Cara Dizon"], travelerBirthdates: ["1990-01-01"], plan: "full", acknowledgedCloseTrips: true }, NOW);
    s = receipt(cara.state, cara.bookingId, "u_cara", "R3");
    expect(left(s, x)).toBe(0);
    s = receipt(s, x.ana, "u_ana", "R4");
    expect(s.payments.at(-1)).toMatchObject({ bookingId: x.ana, status: "submitted" });
    expect(left(s, x)).toBe(0);
  });

  it("a QR payment that lands after the trip filled is owed back in full and takes no seat", () => {
    const x = setup();
    let s = qr(x.s, x.ben, "u_ben", "pi_ben");
    s = receipt(s, x.ana, "u_ana", "R1");
    const owed = s.bookings.find((b) => b.id === x.ben)!.qr!.amount;
    s = A.settleQrPayment(s, { bookingId: x.ben, intentId: "pi_ben", paymentId: "pay_pm" }, NOW);
    const ben = s.bookings.find((b) => b.id === x.ben)!;
    expect(s.refunds.filter((r) => r.bookingId === x.ben)).toMatchObject([{ amount: owed, mandatory: true }]);
    expect(holdsSeats(ben, s.payments)).toBe(false);
    expect(left(s, x)).toBe(1);
  });
});

describe("holdsSeats", () => {
  const b = (status: Booking["status"], extra: Partial<Booking> = {}) => ({ id: "bk", status, ...extra }) as Booking;
  const pay = (status: Payment["status"]) => ({ id: "p", bookingId: "bk", status, amount: 100 }) as Payment;
  it("follows the money", () => {
    expect(holdsSeats(b("awaiting_payment"), [])).toBe(false);
    expect(holdsSeats(b("awaiting_payment"), [pay("rejected")])).toBe(false);
    expect(holdsSeats(b("awaiting_payment"), [pay("submitted")])).toBe(true);
    expect(holdsSeats(b("awaiting_payment"), [pay("verified")])).toBe(true);
    expect(holdsSeats(b("confirmed"), [])).toBe(true);
    expect(holdsSeats(b("completed"), [])).toBe(true);
    expect(holdsSeats(b("expired"), [pay("verified")])).toBe(false);
    expect(holdsSeats(b("cancelled", { seatsKept: true }), [])).toBe(true);
  });
});

describe("notices around a booking", () => {
  it("tells the traveler what is left to pay when a travel fund only part-pays", () => {
    const x = setup();
    const s = structuredClone(x.s);
    const org = s.packages.find((p) => p.id === x.pkgId)!.organizerId;
    s.travelFunds = [{ id: "tf_1", travelerId: "u_cara", organizerId: org, total: 1000, amount: 1000, expiresOn: "2030-01-01", sourceBookingId: "bk_old" }];
    const r = A.requestBooking(s, { packageId: x.pkgId, travelerId: "u_cara", travelerNames: ["Cara Dizon"], travelerBirthdates: ["1990-01-01"], plan: "full", useFundId: "tf_1", acknowledgedCloseTrips: true }, NOW);
    const b = r.state.bookings.find((y) => y.id === r.bookingId)!;
    const rest = b.pricePerSeat - 1000;
    const n = r.state.notifications.find((y) => y.userId === "u_cara")!;
    expect(n.body).toContain(`₱${rest.toLocaleString("en-PH")}`);
    expect(n.body).toMatch(/24 hours/);
    expect(n.href).toBe(`/bookings/${r.bookingId}/pay`);
  });

  it("links the organizer's date-change notices to the departure", () => {
    const s = createSeed(NOW);
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === pkg.id)!;
    const plus = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const moved = A.rescheduleDeparture(s, { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(pkg.content.startDate, 30), endDate: plus(pkg.content.endDate, 30), reason: "Typhoon" }, NOW);
    const href = `/organizer/departures/${pkg.id}`;
    const accepted = A.respondToDateChange(moved, { bookingId: ana.id, travelerId: "u_ana", accept: true }, NOW);
    expect(accepted.notifications.find((n) => n.title === "New dates accepted")!.href).toBe(href);
    const start = new Date(`${plus(pkg.content.startDate, 30)}T00:00:00+08:00`);
    const lapsed = A.reconcile(moved, start);
    expect(lapsed.notifications.find((n) => n.title === "No answer to the new dates")!.href).toBe(href);
  });
});
