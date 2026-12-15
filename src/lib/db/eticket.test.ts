import { describe, expect, it } from "vitest";
import { dropQrPayment, requestBooking, setAsideQrPayment, settleQrPayment, startQrPayment } from "./actions";
import { liveBookingOnTrip, refundDueBy, slotsLeft } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const tickets = (s: DbState) => s.notifications.filter((n) => n.title === "Your e-ticket");

function booked() {
  const s = createSeed();
  const pkg = s.packages.find((p) => p.status === "published" && p.content.startDate > s.seededAt.slice(0, 10) && slotsLeft(p, s.bookings, s.payments) > 2 && !liveBookingOnTrip(s.bookings, "u_ben", p.id))!;
  return requestBooking(s, { packageId: pkg.id, travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", acknowledgedCloseTrips: true });
}

describe("e-ticket", () => {
  it("is sent once, when a GCash payment pays the booking in full", () => {
    const { state, bookingId } = booked();
    expect(tickets(state)).toHaveLength(0);
    const waiting = startQrPayment(state, { bookingId, travelerId: "u_ben", intentId: "pi_1", image: "", channel: "gcash", payUrl: "https://x.test" });
    const paid = settleQrPayment(waiting, { bookingId, intentId: "pi_1", paymentId: "pay_1" });
    expect(paid.payments.at(-1)?.channel).toBe("gcash");
    expect(tickets(paid)).toHaveLength(1);
    expect(tickets(paid)[0].body).toContain(bookingId);
    expect(tickets(settleQrPayment(paid, { bookingId, intentId: "pi_1", paymentId: "pay_1" }))).toHaveLength(1);
  });
});

describe("cash refunds", () => {
  it("are due 7 days after they were decided, else requested", () => {
    expect(refundDueBy({ requestedAt: "2026-03-01T00:00:00.000Z" })).toBe("2026-03-08T00:00:00.000Z");
    expect(refundDueBy({ requestedAt: "2026-03-01T00:00:00.000Z", decidedAt: "2026-03-02T00:00:00.000Z" })).toBe("2026-03-09T00:00:00.000Z");
  });
});

describe("changing how to pay", () => {
  const start = (s: DbState, bookingId: string, intentId: string) => startQrPayment(s, { bookingId, travelerId: "u_ben", intentId, image: "", channel: "gcash", payUrl: "https://x.test" });

  it("still records money paid on the attempt that was set aside", () => {
    const { state, bookingId } = booked();
    const set = setAsideQrPayment(start(state, bookingId, "pi_old"), { bookingId, intentId: "pi_old" });
    expect(set.bookings.find((b) => b.id === bookingId)!.qr).toBeUndefined();
    const second = start(set, bookingId, "pi_new");
    const paid = settleQrPayment(second, { bookingId, intentId: "pi_old", paymentId: "pay_old" });
    expect(paid.payments.filter((p) => p.bookingId === bookingId && p.status === "verified")).toHaveLength(1);
    expect(paid.bookings.find((b) => b.id === bookingId)!.qr?.intentId).toBe("pi_new");
    // paying the second one too: the extra money is owed back
    const twice = settleQrPayment(paid, { bookingId, intentId: "pi_new", paymentId: "pay_new" });
    expect(twice.refunds.filter((r) => r.bookingId === bookingId)).toHaveLength(1);
  });

  it("forgets an attempt that expired", () => {
    const { state, bookingId } = booked();
    const set = setAsideQrPayment(start(state, bookingId, "pi_old"), { bookingId, intentId: "pi_old" });
    const gone = dropQrPayment(set, { bookingId, intentId: "pi_old" });
    expect(gone.bookings.find((b) => b.id === bookingId)!.droppedQr).toEqual([]);
  });
});
