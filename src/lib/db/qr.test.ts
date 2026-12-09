import { describe, expect, it } from "vitest";
import {
  approveBooking, cancelBooking, dropQrPayment, reconcile, requestBooking, requestRefund,
  settleQrPayment, startQrPayment, submitReceipt, verifyReceipt,
} from "./actions";
import { bookingTotal, verifiedPaid } from "./rules";
import { createSeed } from "./seed";
import type { DbState, PaymentPlan } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const later = (hours: number, from = NOW) => new Date(from.getTime() + hours * 3_600_000);

function approved(plan: PaymentPlan = "down_plus_balance") {
  const seed = createSeed(NOW);
  const pkg = seed.packages.find((p) => p.id === "pk_siargao")!;
  const ben = seed.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = seed.users.find((u) => u.role === "admin")!.id;
  seed.bookings = seed.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(seed, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan }, NOW);
  const state = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  return { state, id: r.bookingId, ben, admin, start: pkg.content.startDate };
}
const booking = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;
const start = (s: DbState, x: { id: string; ben: string }, intentId = "pi_one", at = NOW) =>
  startQrPayment(s, { bookingId: x.id, travelerId: x.ben, intentId, image: "data:image/png;base64,AA==" }, at);
const settle = (s: DbState, x: { id: string }, intentId = "pi_one", at = NOW) =>
  settleQrPayment(s, { bookingId: x.id, intentId, paymentId: "pay_paymongo" }, at);

describe("paying by QR", () => {
  it("keeps the code with the real price on it", () => {
    const x = approved("full");
    const b = booking(start(x.state, x), x.id);
    expect(b.qr).toMatchObject({ intentId: "pi_one", kind: "full", amount: bookingTotal(b) });
  });

  it("confirms the booking for the full price once PayMongo says paid", () => {
    const x = approved("full");
    const s = settle(start(x.state, x), x);
    const b = booking(s, x.id);
    expect(b.status).toBe("confirmed");
    expect(b.qr).toBeUndefined();
    expect(verifiedPaid(s.payments, x.id)).toBe(bookingTotal(b));
    expect(s.payments.find((p) => p.bookingId === x.id)).toMatchObject({ method: "qr", intentId: "pi_one", referenceNumber: "pay_paymongo" });
  });

  it("counts a code once however many browsers report it", () => {
    const x = approved("full");
    const once = settle(start(x.state, x), x);
    expect(settle(once, x)).toBe(once);
  });

  it("pays the down payment, then the balance", () => {
    const x = approved();
    const down = settle(start(x.state, x), x);
    expect(booking(down, x.id).status).toBe("confirmed");
    const all = settle(start(down, x, "pi_two"), x, "pi_two");
    expect(verifiedPaid(all.payments, x.id)).toBe(bookingTotal(booking(all, x.id)));
    expect(all.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });

  it("refuses a second code while one waits, and anyone else's booking", () => {
    const x = approved();
    const s = start(x.state, x);
    expect(() => start(s, x, "pi_two")).toThrow("already waiting");
    expect(() => startQrPayment(x.state, { bookingId: x.id, travelerId: "someone", intentId: "pi_x", image: "x" }, NOW)).toThrow("not your booking");
  });

  it("holds the slots while a code waits, and lets them go once it is dropped", () => {
    const x = approved();
    const s = start(x.state, x, "pi_one", later(23.9));
    expect(booking(reconcile(s, later(24.2)), x.id).status).toBe("awaiting_payment");
    const dropped = dropQrPayment(s, { bookingId: x.id, intentId: "pi_one" });
    expect(booking(reconcile(dropped, later(24.2)), x.id).status).toBe("expired");
  });

  it("stops holding after a week if nobody can check the code", () => {
    const x = approved();
    expect(booking(reconcile(start(x.state, x), later(25)), x.id).status).toBe("awaiting_payment");
    expect(booking(reconcile(start(x.state, x), later(7 * 24 + 1)), x.id).status).toBe("expired");
  });

  it("does not forfeit a down payment while the balance code waits", () => {
    const x = approved();
    const down = settle(start(x.state, x), x);
    const week = new Date(new Date(`${x.start}T00:00:00+08:00`).getTime() - 7 * 86_400_000);
    const s = start(down, x, "pi_two", later(-1, week));
    expect(booking(reconcile(s, later(1, week)), x.id).status).toBe("confirmed");
  });

  it("sends back money that arrives after the traveler cancelled", () => {
    const x = approved("full");
    const gone = cancelBooking(start(x.state, x), { bookingId: x.id, travelerId: x.ben }, NOW);
    const s = settle(gone, x);
    expect(booking(s, x.id).status).toBe("cancelled");
    expect(s.refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: bookingTotal(booking(s, x.id)), mandatory: true, status: "organizer_approved" });
  });

  it("drops the backup receipt for the same money", () => {
    const x = approved("full");
    const both = submitReceipt(start(x.state, x), { bookingId: x.id, travelerId: x.ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "R1" }, NOW);
    const s = settle(both, x);
    expect(s.payments.filter((p) => p.bookingId === x.id).map((p) => p.status).sort()).toEqual(["rejected", "verified"]);
    expect(verifiedPaid(s.payments, x.id)).toBe(bookingTotal(booking(s, x.id)));
  });

  it("sends back the extra when a receipt was already verified for the same money", () => {
    const x = approved("full");
    let s = submitReceipt(start(x.state, x), { bookingId: x.id, travelerId: x.ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "R1" }, NOW);
    const p = s.payments.find((q) => q.bookingId === x.id)!;
    s = settle(verifyReceipt(s, { paymentId: p.id, adminId: x.admin, amountReceived: p.amount }, NOW), x);
    expect(s.refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: p.amount, mandatory: true });
  });

  it("does not take a refund request while a balance code is open", () => {
    const x = approved();
    const s = start(settle(start(x.state, x), x), x, "pi_two");
    expect(() => requestRefund(s, { bookingId: x.id, travelerId: x.ben, reason: "Sick" }, NOW)).toThrow("QR payment is still open");
  });
});
