import { describe, expect, it } from "vitest";
import { cancelDeparture, rejectReceipt, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-01T02:00:00Z");

function setup() {
  const s = createSeed(NOW);
  const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  const r = requestBooking(s, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "down_plus_balance" }, NOW);
  let st = r.state;
  st = submitReceipt(st, { bookingId: r.bookingId, travelerId: ben, method: "gcash", receiptName: "r.png", receiptData: null, referenceNumber: "REF1" }, NOW);
  return { st, id: r.bookingId, admin, org: pkg.organizerId, pkg: pkg.id };
}

describe("a receipt still waiting when the trip is cancelled", () => {
  it("is not rejected: the admin can verify it and it is refunded in full", () => {
    const x = setup();
    let st = cancelDeparture(x.st, { packageId: x.pkg, organizerId: x.org, reason: "Typhoon" }, NOW);
    const p = st.payments.find((q) => q.bookingId === x.id)!;
    expect(p.status).toBe("submitted");
    st = verifyReceipt(st, { paymentId: p.id, adminId: x.admin, amountReceived: p.amount }, NOW);
    const b = st.bookings.find((q) => q.id === x.id)!;
    expect(b.status).toBe("cancelled");
    const rf = st.refunds.filter((q) => q.bookingId === x.id);
    expect(rf).toHaveLength(1);
    expect(rf[0].amount).toBe(p.amount);
  });
  it("can still be rejected as fake", () => {
    const x = setup();
    let st = cancelDeparture(x.st, { packageId: x.pkg, organizerId: x.org, reason: "Typhoon" }, NOW);
    const p = st.payments.find((q) => q.bookingId === x.id)!;
    st = rejectReceipt(st, { paymentId: p.id, adminId: x.admin, reason: "Blurry" }, NOW);
    expect(st.payments.find((q) => q.id === p.id)!.status).toBe("rejected");
  });
});

import { moneySummary } from "./planning";
describe("organizer Collected", () => {
  it("does not count travel fund payments twice", () => {
    const x = setup();
    const st = structuredClone(x.st);
    const base = moneySummary(st, x.org).collected;
    // Credit made from this organizer's booking and spent with them again: taken off once, counted once.
    st.credits = [...(st.credits ?? []), { id: "tf_x", travelerId: "u_x", total: 700, amount: 0, issuedAt: NOW.toISOString(), expiresOn: "2027-12-31", sourceBookingId: x.id }];
    st.payments.push({ id: "pay_f", bookingId: x.id, kind: "down", amount: 700, method: "fund", fundId: "tf_x", receiptName: "Travel fund", receiptData: null, status: "verified", submittedAt: NOW.toISOString(), decidedAt: NOW.toISOString() });
    expect(moneySummary(st, x.org).collected).toBe(base);
  });
});

describe("organizer Released", () => {
  it("adds up what Lakbay already paid out, after its cut", () => {
    const x = setup();
    const st = structuredClone(x.st);
    expect(moneySummary(st, x.org).released).toBe(0);
    st.bookings.find((b) => b.id === x.id)!.release = { at: NOW.toISOString(), amount: 900, cut: 100 };
    expect(moneySummary(st, x.org).released).toBe(900);
  });
});
