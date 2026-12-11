import { describe, expect, it } from "vitest";
import { approveBooking, decideLatePayment, reconcile, recordRefund, refundRejectedPayment, rejectReceipt, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { closedRejectedReceipts } from "./organizer-selectors";
import { createSeed } from "./seed";
import { heldAmount } from "./rules";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const HOUR = 3600_000;

/** Ben asks for a seat, the organizer approves, Ben uploads a receipt. */
function paid() {
  const seed = createSeed(NOW);
  const pkg = seed.packages.find((p) => p.id === "pk_siargao")!;
  const ben = seed.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = seed.users.find((u) => u.role === "admin")!.id;
  seed.bookings = seed.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(seed, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" }, NOW);
  const bookingId = r.bookingId;
  let s = approveBooking(r.state, { bookingId, organizerId: pkg.organizerId }, NOW);
  const due = s.bookings.find((b) => b.id === bookingId)!;
  s = submitReceipt(s, { bookingId, travelerId: ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "REF1" }, NOW);
  const payment = s.payments.find((p) => p.bookingId === due.id)!;
  return { s, bookingId, payment, admin, pkg };
}
const booking = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;

describe("money received on a rejected receipt", () => {
  const expired = () => {
    const x = paid();
    const rejected = rejectReceipt(x.s, { paymentId: x.payment.id, adminId: x.admin, reason: "wrong picture" }, NOW);
    return { ...x, s: reconcile(rejected, new Date(NOW.getTime() + 25 * HOUR)) };
  };

  it("is listed once the booking closes", () => {
    const { s, bookingId, payment } = expired();
    expect(booking(s, bookingId).status).toBe("expired");
    expect(closedRejectedReceipts(s).map((r) => r.payment.id)).toContain(payment.id);
  });

  it("goes back in full with a reference, once", () => {
    const { s, bookingId, payment, admin } = expired();
    const done = refundRejectedPayment(s, { paymentId: payment.id, adminId: admin, reference: "RF-1" }, NOW);
    const refund = done.refunds.find((r) => r.bookingId === bookingId)!;
    expect(refund).toMatchObject({ amount: payment.amount, status: "recorded", reference: "RF-1" });
    expect(heldAmount(bookingId, done.payments, done.refunds)).toBe(0);
    expect(booking(done, bookingId).status).toBe("expired");
    expect(closedRejectedReceipts(done).map((r) => r.payment.id)).not.toContain(payment.id);
    expect(() => refundRejectedPayment(done, { paymentId: payment.id, adminId: admin, reference: "RF-2" }, NOW)).toThrow();
  });

  it("never refunds one transfer twice", () => {
    const { s, bookingId, payment, admin } = expired();
    const twice = structuredClone(s);
    twice.payments.push({ ...payment, id: "pay_again", status: "rejected" });
    const done = refundRejectedPayment(twice, { paymentId: payment.id, adminId: admin, reference: "RF-1" }, NOW);
    expect(() => refundRejectedPayment(done, { paymentId: "pay_again", adminId: admin, reference: "RF-2" }, NOW)).toThrow(/already/i);
    expect(closedRejectedReceipts(done).filter((r) => r.view.booking.id === bookingId)).toHaveLength(0);
  });

  it("needs a reference and a closed booking", () => {
    const { s, payment, admin } = expired();
    expect(() => refundRejectedPayment(s, { paymentId: payment.id, adminId: admin, reference: " " }, NOW)).toThrow(/reference/i);
    const open = paid();
    const rejected = rejectReceipt(open.s, { paymentId: open.payment.id, adminId: open.admin, reason: "blurry" }, NOW);
    expect(() => refundRejectedPayment(rejected, { paymentId: open.payment.id, adminId: open.admin, reference: "RF-1" }, NOW)).toThrow(/still open/i);
  });
});

describe("a payment Lakbay checked after departure", () => {
  /** The receipt is sent before the trip and verified after it started. */
  function late() {
    const x = paid();
    const after = new Date(`${x.pkg.content.startDate}T12:00:00+08:00`);
    const s = verifyReceipt(x.s, { paymentId: x.payment.id, adminId: x.admin, amountReceived: x.payment.amount }, after);
    return { ...x, s, after };
  }

  it("can be refunded in full when the traveler could not join", () => {
    const { s, bookingId, payment, admin, after } = late();
    const done = decideLatePayment(s, { paymentId: payment.id, adminId: admin, decision: "refund_full", note: "We checked it too late." }, after);
    const refund = done.refunds.find((r) => r.bookingId === bookingId)!;
    expect(refund).toMatchObject({ amount: payment.amount, status: "approved", origin: "admin" });
    const sent = recordRefund(done, { refundId: refund.id, actorId: admin, reference: "RF-9" }, after);
    expect(booking(sent, bookingId).status).toBe("cancelled");
    expect(heldAmount(bookingId, sent.payments, sent.refunds)).toBe(0);
  });
});
