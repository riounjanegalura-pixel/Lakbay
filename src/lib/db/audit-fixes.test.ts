import { describe, expect, it } from "vitest";
import * as A from "./actions";
import { daysBefore, heldAmount, startOfDay } from "./rules";
import { createSeed } from "./seed";
import type { DbState, PackageContent } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

function base() {
  const s = createSeed(NOW);
  const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
  const ben = s.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s.users.find((u) => u.role === "admin")!.id;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben);
  return { s, pkg, ben, admin, org: pkg.organizerId };
}
type Base = ReturnType<typeof base>;

const ask = (x: Base, s: DbState, extra: Partial<A.RequestBookingInput> = {}) =>
  A.requestBooking(s, { packageId: x.pkg.id, travelerId: x.ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", ...extra }, NOW);

function approved(x: Base, extra: Partial<A.RequestBookingInput> = {}, from = x.s) {
  const r = ask(x, from, extra);
  return { id: r.bookingId, s: r.state };
}
const receipt = (x: Base, s: DbState, id: string, now = NOW) =>
  A.submitReceipt(s, { bookingId: id, travelerId: x.ben, method: "gcash", referenceNumber: `R1-${s.payments.length}`, receiptName: "r.jpg", receiptData: null }, now);
const waiting = (s: DbState, id: string) => s.payments.find((p) => p.bookingId === id && p.status === "submitted")!;
function verify(x: Base, s: DbState, id: string, now = NOW, amount?: number) {
  const p = waiting(s, id);
  return A.verifyReceipt(s, { paymentId: p.id, adminId: x.admin, amountReceived: amount ?? p.amount }, now);
}
function paid(x: Base, extra: Partial<A.RequestBookingInput> = {}) {
  const a = approved(x, extra);
  return { id: a.id, s: verify(x, receipt(x, a.s, a.id), a.id) };
}
const bk = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;
const refundOf = (s: DbState, id: string) => s.refunds.find((r) => r.bookingId === id)!;

function send(x: Base, s: DbState, refundId: string) {
  const bookingId = s.refunds.find((r) => r.id === refundId)!.bookingId;
  const withNumber = A.setRefundGcash(s, { bookingId, travelerId: x.ben, gcash: "09171234567" }, NOW);
  return A.recordRefund(withNumber, { refundId, actorId: x.admin, reference: "OUT1" }, NOW);
}

describe("C1: returning extra money keeps the booking", () => {
  it("an overpayment refund leaves the booking confirmed and fully paid", () => {
    const x = base();
    const a = approved(x);
    let s = A.startQrPayment(a.s, { bookingId: a.id, travelerId: x.ben, intentId: "pi_abc123456", image: "x" }, NOW);
    s = verify(x, receipt(x, s, a.id), a.id);
    s = A.settleQrPayment(s, { bookingId: a.id, intentId: "pi_abc123456", paymentId: "pay_x" }, NOW);
    s = send(x, s, refundOf(s, a.id).id);
    expect(bk(s, a.id).status).toBe("confirmed");
    expect(bk(s, a.id).paymentStatus).toBe("fully_paid");
  });
});

describe("C2: ids are not shared between devices", () => {
  it("two devices booking from the same data get different ids", () => {
    const x = base();
    expect(ask(x, x.s).bookingId).not.toBe(ask(x, x.s).bookingId);
  });
  it("redoing a change keeps the id the screen already has", () => {
    const x = base();
    const run = A.stableIds(() => ask(x, x.s));
    const first = run(x.s);
    const redo = run(x.s);
    expect(redo.bookingId).toBe(first.bookingId);
  });
});

describe("C3: a waiting receipt can still be checked", () => {
  it("after the traveler leaves a suspended organizer's trip", () => {
    const x = base();
    const a = approved(x);
    let s = receipt(x, a.s, a.id);
    s = A.setOrganizerSuspended(s, { adminId: x.admin, organizerId: x.org, suspended: true, reason: "Checks" }, NOW);
    s = A.leaveSuspendedTrip(s, { bookingId: a.id, travelerId: x.ben }, NOW);
    const amount = waiting(s, a.id).amount;
    s = verify(x, s, a.id);
    expect(refundOf(s, a.id).amount).toBe(amount);
  });
});

describe("C4: credit spent on a booking", () => {
  function funded() {
    const x = base();
    const price = x.pkg.content.pricePerSeat;
    x.s.credits = [{ id: "tf_t", travelerId: x.ben, total: price, amount: price, issuedAt: "2026-01-01T00:00:00.000Z", expiresOn: "2030-01-01", sourceBookingId: "bk_old" }];
    return { x, price, a: approved(x, {}) };
  }
  it("comes back as new credit, less the fee, when the traveler cancels; the fee stays held", () => {
    const { x, price, a } = funded();
    const s = A.cancelForCredit(a.s, { bookingId: a.id, travelerId: x.ben, reason: "Cannot go" }, NOW);
    expect(s.refunds.some((r) => r.bookingId === a.id)).toBe(false);
    expect(bk(s, a.id).status).toBe("cancelled");
    const back = price - Math.round(price * 0.1);
    expect(s.credits.find((c) => c.sourceBookingId === a.id)!.amount).toBe(back);
    expect(heldAmount(a.id, s.payments, s.refunds, s.credits)).toBe(price - back);
  });
});

describe("C5: a live trip cannot be moved into the past", () => {
  const past = (c: PackageContent): PackageContent => ({ ...c, startDate: "2026-01-10", endDate: "2026-01-12", balanceDueDate: "2025-12-01" });
  it("the organizer cannot send such an edit", () => {
    const x = base();
    expect(() => A.savePackage(x.s, { packageId: x.pkg.id, organizerId: x.org, content: past(x.pkg.content) }, NOW)).toThrow(/future/);
  });
  it("the admin cannot approve one already waiting, or a new listing whose date passed", () => {
    const x = base();
    const s = structuredClone(x.s);
    const p = s.packages.find((q) => q.id === x.pkg.id)!;
    p.pendingEdit = past(p.content);
    expect(() => A.approvePackage(s, { adminId: x.admin, packageId: p.id }, NOW)).toThrow(/future/);
    p.pendingEdit = null;
    p.status = "pending_review";
    p.content = past(p.content);
    expect(() => A.approvePackage(s, { adminId: x.admin, packageId: p.id }, NOW)).toThrow(/future/);
  });
});

describe("C6: what the trip is needs review", () => {
  it("name, destination, itinerary and exclusions wait for the admin", () => {
    const x = base();
    const c = x.pkg.content;
    for (const change of [{ name: "Other" }, { destination: "Elsewhere" }, { itinerary: [{ title: "x", details: "y" }] }, { exclusions: ["Everything"] }]) {
      const s = A.savePackage(x.s, { packageId: x.pkg.id, organizerId: x.org, content: { ...c, ...change } }, NOW);
      expect(s.packages.find((p) => p.id === x.pkg.id)!.pendingEdit).not.toBeNull();
    }
  });
});

describe("C7: a rejected balance receipt leaves time to send another", () => {
  it("is not forfeited right after rejection inside the last week", () => {
    const x = base();
    const a = paid(x, { plan: "down_plus_balance" });
    let s = receipt(x, a.s, a.id);
    const late = new Date(`${daysBefore(x.pkg.content.startDate, 5)}T10:00:00+08:00`);
    s = A.rejectReceipt(s, { paymentId: waiting(s, a.id).id, adminId: x.admin, reason: "Blurry" }, late);
    expect(bk(A.reconcile(s, late), a.id).status).toBe("confirmed");
  });
});

describe("C9: a suspended organizer cannot move a departure", () => {
  it("refuses the reschedule", () => {
    const x = base();
    const s = A.setOrganizerSuspended(x.s, { adminId: x.admin, organizerId: x.org, suspended: true, reason: "Checks" }, NOW);
    expect(() => A.rescheduleDeparture(s, { packageId: x.pkg.id, organizerId: x.org, startDate: "2027-09-01", endDate: "2027-09-03", reason: "Rain" }, NOW)).toThrow(/suspended/);
  });
});

describe("C10: a full payment checked after departure", () => {
  it("is kept and held for an admin decision, with no automatic refund", () => {
    const x = base();
    const a = approved(x);
    const s = verify(x, receipt(x, a.s, a.id), a.id, new Date(startOfDay(x.pkg.content.startDate).getTime() + 3_600_000));
    expect(bk(s, a.id).status).toBe("confirmed");
    expect(s.refunds.some((r) => r.bookingId === a.id)).toBe(false);
    expect(s.payments.find((p) => p.bookingId === a.id)?.lateReview).toMatchObject({ cause: "lakbay_late" });
  });
});

describe("M3: an organizer can take back what is waiting", () => {
  it("withdraws a pending edit and a listing in review, and deletes a draft", () => {
    const x = base();
    let s = A.savePackage(x.s, { packageId: x.pkg.id, organizerId: x.org, content: { ...x.pkg.content, name: "Other" } }, NOW);
    s = A.withdrawSubmission(s, { packageId: x.pkg.id, organizerId: x.org });
    expect(s.packages.find((p) => p.id === x.pkg.id)!.pendingEdit).toBeNull();
    const draft = A.createPackageDraft(s, { organizerId: x.org }, NOW);
    expect(A.deleteDraft(draft.state, { packageId: draft.packageId, organizerId: x.org }).packages.some((p) => p.id === draft.packageId)).toBe(false);
    expect(() => A.deleteDraft(s, { packageId: x.pkg.id, organizerId: x.org })).toThrow(/draft/);
  });
});

describe("M4: an ended trip with a balance unpaid is closed", () => {
  const end = (x: Base) => new Date(`${x.pkg.content.endDate}T00:00:00Z`).getTime() + 3 * 86_400_000;
  function unpaid() {
    const x = base();
    const a = paid(x, { plan: "down_plus_balance" });
    // A booking that went through a date change is not forfeited automatically.
    bk(a.s, a.id).dateChange = { oldStart: "2027-01-01", oldEnd: "2027-01-02", newStart: x.pkg.content.startDate, newEnd: x.pkg.content.endDate, offeredAt: NOW.toISOString(), status: "accepted" };
    return { x, ...a };
  }
  it("cancels it when the joiner was not checked in", () => {
    const { x, s, id } = unpaid();
    expect(bk(A.reconcile(s, new Date(end(x))), id).status).toBe("cancelled");
  });
  it("completes it when they were checked in", () => {
    const { x, s, id } = unpaid();
    bk(s, id).checkedIn = [0];
    expect(bk(A.reconcile(s, new Date(end(x))), id).status).toBe("completed");
  });
});

describe("M5: Lakbay credit does not fail quietly", () => {
  it("a used-up credit is simply not applied", () => {
    const x = base();
    x.s.credits = [{ id: "tf_t", travelerId: x.ben, total: 500, amount: 0, issuedAt: "2026-01-01T00:00:00.000Z", expiresOn: "2030-01-01", sourceBookingId: "bk_old" }];
    const r = ask(x, x.s, {});
    expect(r.state.payments.some((p) => p.bookingId === r.bookingId)).toBe(false);
  });
  it("reminds once before credit expires", () => {
    const x = base();
    x.s.credits = [{ id: "tf_t", travelerId: x.ben, total: 500, amount: 500, issuedAt: "2026-01-01T00:00:00.000Z", expiresOn: "2026-12-20", sourceBookingId: "bk_old" }];
    const once = A.reconcile(x.s, NOW);
    expect(once.notifications.filter((n) => n.title === "Lakbay credit expires soon")).toHaveLength(1);
    expect(A.reconcile(once, NOW).notifications.filter((n) => n.title === "Lakbay credit expires soon")).toHaveLength(1);
  });
});

describe("M6: the booker stays an adult", () => {
  it("refuses a minor replacing the first joiner", () => {
    const x = base();
    const a = paid(x);
    expect(() => A.requestSwap(a.s, { bookingId: a.id, travelerId: x.ben, index: 0, name: "Kid Lim", birthdate: "2015-01-01", idFile: { name: "id.jpg", data: "data:image/jpeg;base64,/9j/" } }, NOW)).toThrow(/18/);
  });
});

describe("D7: an unanswered QR code is not expired after a day", () => {
  it("keeps the hold while PayMongo has not answered", () => {
    const x = base();
    const a = approved(x);
    const s = A.startQrPayment(a.s, { bookingId: a.id, travelerId: x.ben, intentId: "pi_abc123456", image: "x" }, NOW);
    expect(bk(A.reconcile(s, later(1.5)), a.id).status).toBe("awaiting_payment");
    expect(bk(A.reconcile(s, later(3)), a.id).status).toBe("expired");
  });
});

describe("M2 and M8", () => {
  it("marks announcements so they are never emailed as booking events", () => {
    const x = base();
    const a = paid(x);
    const s = A.postAnnouncement(a.s, { packageId: x.pkg.id, organizerId: x.org, title: "Refund sent", text: "hi" }, NOW);
    expect(s.notifications[0].announcement).toBe(true);
  });
  it("returned fund credit does not read as a rejected receipt", () => {
    const x = base();
    x.s.credits = [{ id: "tf_t", travelerId: x.ben, total: 500, amount: 500, issuedAt: "2026-01-01T00:00:00.000Z", expiresOn: "2030-01-01", sourceBookingId: "bk_old" }];
    const a = approved(x, {});
    expect(bk(A.reconcile(a.s, later(2)), a.id).paymentStatus).toBe("unpaid");
  });
});
