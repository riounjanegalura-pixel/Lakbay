import { describe, expect, it } from "vitest";
import { reconcile, requestBooking, approveBooking, submitReceipt, verifyReceipt } from "./actions";
import { FORFEIT_DAYS, manilaDate, slotsLeft, startOfDay } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** Ben paid ₱500 of ₱2,000 on a trip in 60 days; the balance was due in 30. */
function setup() {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: "pk_forfeit" };
  pkg.content = { ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500, totalSlots: 5, refundable: undefined, refundDaysBefore: undefined };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(s, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "down_plus_balance" }, NOW);
  let st: DbState = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  st = submitReceipt(st, { bookingId: r.bookingId, travelerId: ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "REF1" }, NOW);
  const p = st.payments.find((x) => x.bookingId === r.bookingId)!;
  st = verifyReceipt(st, { paymentId: p.id, adminId: admin, amountReceived: 500 }, NOW);
  return { s: st, id: r.bookingId, org: pkg.organizerId, pkg: pkg.id };
}

describe("an unpaid balance a week before departure", () => {
  const start = day(60);
  const forfeitAt = startOfDay(manilaDate(new Date(startOfDay(start).getTime() - FORFEIT_DAYS * 86_400_000)));
  const booking = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;

  it("cancels the booking, keeps the down payment and keeps the seat empty", () => {
    const x = setup();
    const before = slotsLeft(x.s.packages.find((p) => p.id === x.pkg)!, x.s.bookings);
    const r = reconcile(x.s, forfeitAt);
    const b = booking(r, x.id);
    expect(b).toMatchObject({ status: "cancelled", cancelKind: "overdue", seatsKept: true });
    expect(r.refunds.some((f) => f.bookingId === x.id)).toBe(false);
    expect(slotsLeft(r.packages.find((p) => p.id === x.pkg)!, r.bookings)).toBe(before);
  });

  it("tells the traveler and the organizer once", () => {
    const x = setup();
    const r = reconcile(reconcile(x.s, forfeitAt), new Date(forfeitAt.getTime() + 3_600_000));
    const ben = booking(r, x.id).travelerId;
    // Other trips in the sample data may be cancelled on the same day: count only this one.
    expect(r.notifications.filter((n) => n.userId === ben && n.title === "Booking cancelled").length).toBe(1);
    expect(r.notifications.filter((n) => n.userId === x.org && n.href.endsWith(x.pkg)).length).toBe(1);
  });

  it("waits until that day", () => {
    const x = setup();
    const r = reconcile(x.s, new Date(forfeitAt.getTime() - 60_000));
    expect(booking(r, x.id).status).toBe("confirmed");
  });

  it("leaves a booking with a receipt waiting for review", () => {
    const x = setup();
    const submitted = submitReceipt(x.s, { bookingId: x.id, travelerId: booking(x.s, x.id).travelerId, method: "gcash", receiptName: "b.png", receiptData: null, referenceNumber: "REF2" }, new Date(forfeitAt.getTime() - 3_600_000));
    expect(booking(reconcile(submitted, forfeitAt), x.id).status).toBe("confirmed");
  });
});
