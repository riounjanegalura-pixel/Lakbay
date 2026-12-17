import { describe, expect, it } from "vitest";
import { cancelForRefund, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { manilaDate } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const DAY = 86_400_000;
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * DAY));
const BEN = "u_ben";

function paid() {
  const s: DbState = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const pkg = { ...structuredClone(src), id: "pk_c", organizerId: "u_org1", status: "published" as const };
  pkg.content = { ...pkg.content, name: "Coron weekend", startDate: day(107), endDate: day(109), balanceDueDate: day(77), pricePerSeat: 3000, downPaymentPerSeat: 500, totalSlots: 10, minSlots: undefined, refundable: true, refundDaysBefore: 14, processingFeePercent: undefined, childPricePerSeat: undefined, infantPricePerSeat: undefined };
  s.packages.push(pkg);
  s.bookings = s.bookings.filter((b) => b.travelerId !== BEN);
  const r = requestBooking(s, { packageId: "pk_c", travelerId: BEN, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true }, NOW);
  let t = submitReceipt(r.state, { bookingId: r.bookingId, travelerId: BEN, method: "gcash", referenceNumber: "C1", receiptName: "r", receiptData: null }, NOW);
  t = verifyReceipt(t, { paymentId: t.payments.at(-1)!.id, adminId: "u_admin", amountReceived: 3000 }, NOW);
  return { s: t, id: r.bookingId };
}

describe("cancelling for cash with the number confirmed", () => {
  it("saves the normalised number in the same step", () => {
    const { s, id } = paid();
    const t = cancelForRefund(s, { bookingId: id, travelerId: BEN, gcash: "+63 917 123 4567" }, NOW);
    const b = t.bookings.find((x) => x.id === id)!;
    expect(b.status).toBe("cancelled");
    expect(b.refundGcash).toBe("09171234567");
  });
  it("throws on a bad number and leaves the booking confirmed", () => {
    const { s, id } = paid();
    expect(() => cancelForRefund(s, { bookingId: id, travelerId: BEN, gcash: "123" }, NOW)).toThrow();
    expect(s.bookings.find((x) => x.id === id)!.status).toBe("confirmed");
  });
  it("still works without a number", () => {
    const { s, id } = paid();
    const t = cancelForRefund(s, { bookingId: id, travelerId: BEN }, NOW);
    expect(t.bookings.find((x) => x.id === id)!.status).toBe("cancelled");
  });
});
