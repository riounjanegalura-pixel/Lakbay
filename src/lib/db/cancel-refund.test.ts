import { describe, expect, it } from "vitest";
import { cancelForCredit, cancelForRefund, cashCancelRefusal, recordRefund, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { creditBalance, heldAmount, manilaDate, slotsLeft, verifiedPaid } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const DAY = 86_400_000;
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * DAY));
const BEN = "u_ben";

/** Ben paid ₱3,000 in full for a trip 107 days away, refundable until 14 days before. */
function paid(start = 107, refundable = true) {
  const s: DbState = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const pkg = { ...structuredClone(src), id: "pk_c", organizerId: "u_org1", status: "published" as const };
  pkg.content = { ...pkg.content, name: "Coron weekend", startDate: day(start), endDate: day(start + 2), balanceDueDate: day(start - 30), pricePerSeat: 3000, downPaymentPerSeat: 500, totalSlots: 10, minSlots: undefined, refundable, refundDaysBefore: 14, processingFeePercent: undefined, childPricePerSeat: undefined, infantPricePerSeat: undefined };
  s.packages.push(pkg);
  s.bookings = s.bookings.filter((b) => b.travelerId !== BEN);
  const r = requestBooking(s, { packageId: "pk_c", travelerId: BEN, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true, refundGcash: "0917 123 4567" }, NOW);
  let t = submitReceipt(r.state, { bookingId: r.bookingId, travelerId: BEN, method: "gcash", referenceNumber: "C1", receiptName: "r", receiptData: null }, NOW);
  t = verifyReceipt(t, { paymentId: t.payments.at(-1)!.id, adminId: "u_admin", amountReceived: 3000 }, NOW);
  return { s: t, id: r.bookingId };
}
const input = (id: string) => ({ bookingId: id, travelerId: BEN });

describe("cancelling a paid booking for a cash refund", () => {
  it("cancels at once, reopens the seat and owes the money back less the 10% fee", () => {
    const { s, id } = paid();
    const t = cancelForRefund(s, input(id), NOW);
    expect(t.bookings.find((b) => b.id === id)).toMatchObject({ status: "cancelled", cancelKind: "traveler" });
    const rf = t.refunds.filter((r) => r.bookingId === id);
    expect(rf).toHaveLength(1);
    expect(rf[0]).toMatchObject({ amount: 2700, status: "approved", origin: "traveler", mandatory: true });
    expect(slotsLeft(t.packages.find((p) => p.id === "pk_c")!, t.bookings, t.payments)).toBe(10);
    expect(creditBalance(t, BEN, NOW)).toBe(0);
    // The fee stays held for the organizer; Lakbay is told to send the rest.
    expect(t.notifications.some((n) => n.title === "Refund to send" && /refund is owed/.test(n.body))).toBe(true);
    expect(t.notifications.some((n) => n.userId === BEN && n.title === "Booking cancelled" && /2,700/.test(n.body))).toBe(true);
  });

  it("Lakbay sends it, and the held money drops to the fee", () => {
    const { s, id } = paid();
    const t = cancelForRefund(s, input(id), NOW);
    const rf = t.refunds.find((r) => r.bookingId === id)!;
    const sent = recordRefund(t, { refundId: rf.id, actorId: "u_admin", reference: "GC123" }, NOW);
    expect(sent.refunds.find((r) => r.id === rf.id)!.status).toBe("recorded");
    expect(heldAmount(id, sent.payments, sent.refunds, sent.credits)).toBe(300);
    expect(verifiedPaid(sent.payments, id)).toBe(3000);
  });

  it("takes the same fee as the credit way, so the two choices are worth the same", () => {
    const { s, id } = paid();
    const cash = cancelForRefund(s, input(id), NOW).refunds.find((r) => r.bookingId === id)!.amount;
    const credit = creditBalance(cancelForCredit(s, input(id), NOW), BEN, NOW);
    expect(cash).toBe(credit);
  });

  it("is refused outside the refund window, on a non-refundable trip, or after paying with credit", () => {
    const late = paid(10);
    expect(cashCancelRefusal(late.s, input(late.id), NOW)).toMatch(/closed/);
    const fixed = paid(107, false);
    expect(cashCancelRefusal(fixed.s, input(fixed.id), NOW)).toMatch(/non-refundable/);
    const { s, id } = paid();
    s.payments.push({ ...s.payments.at(-1)!, id: "pay_fund", method: "fund", fundId: "cr_x", amount: 100 });
    expect(cashCancelRefusal(s, input(id), NOW)).toMatch(/Lakbay credit/);
    expect(() => cancelForRefund(s, input(id), NOW)).toThrow();
  });

  it("cannot be done twice", () => {
    const { s, id } = paid();
    const t = cancelForRefund(s, input(id), NOW);
    expect(() => cancelForRefund(t, input(id), NOW)).toThrow();
    expect(() => cancelForCredit(t, input(id), NOW)).toThrow();
  });
});
