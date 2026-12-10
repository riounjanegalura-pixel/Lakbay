import { describe, expect, it } from "vitest";
import { approveBooking, reconcile, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-01T02:00:00Z");

/** A down payment sent on time and left unchecked. */
function waiting() {
  const s = createSeed(NOW);
  const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(s, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "down_plus_balance" }, NOW);
  let st = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  st = submitReceipt(st, { bookingId: r.bookingId, travelerId: ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "REF1" }, NOW);
  const p = st.payments.find((x) => x.bookingId === r.bookingId)!;
  const check = (at: Date) => reconcile(verifyReceipt(st, { paymentId: p.id, adminId: admin, amountReceived: p.amount }, at), at);
  return { id: r.bookingId, paid: p.amount, start: pkg.content.startDate, check };
}
const day = (date: string, add: number) => new Date(new Date(`${date}T10:00:00+08:00`).getTime() + add * 86_400_000);

describe("a down payment the admin checks late", () => {
  it("in the last week gives three more days instead of cancelling", () => {
    const x = waiting();
    const s = x.check(day(x.start, -5));
    const b = s.bookings.find((q) => q.id === x.id)!;
    expect(b.status).toBe("confirmed");
    expect(b.balanceDueDate > day(x.start, -5).toISOString().slice(0, 10)).toBe(true);
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });

  it("after the trip started is kept for an admin decision, not refunded automatically", () => {
    const x = waiting();
    const s = x.check(day(x.start, 2));
    expect(s.bookings.find((q) => q.id === x.id)!.status).toBe("confirmed");
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
    expect(s.payments.find((p) => p.bookingId === x.id)?.lateReview).toBeDefined();
  });

  it("checked early leaves the balance date alone", () => {
    const x = waiting();
    const s = x.check(NOW);
    const b = s.bookings.find((q) => q.id === x.id)!;
    expect(b.status).toBe("confirmed");
    expect(b.balanceDueDate < day(x.start, -7).toISOString().slice(0, 10)).toBe(true);
  });
});
