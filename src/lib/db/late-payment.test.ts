import { describe, expect, it } from "vitest";
import {
  approveBooking, decideLatePayment, reconcile, recordRefund, requestBooking, submitReceipt, verifyReceipt,
} from "./actions";
import { cancelDeparture, cancelOverdueBooking } from "./actions";
import { canOrganizerCancelOverdue, isOverdue, lateReview, manilaDate, refundAfterFee, startOfDay } from "./rules";
import { createSeed } from "./seed";
import { bookingView, latePaymentsForAdmin } from "./selectors";
import { adminRefundWork } from "./organizer-selectors";
import { releaseRefusal } from "./rules";
import { auditTrail } from "./reporting";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));
const at = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const PKG = "pk_late";

/** Ben's ₱2,000 full-payment booking on a trip 60 days away: receipt sent at NOW, still unchecked. */
function setup(content: { refundable?: boolean; refundDaysBefore?: number } = {}, plan: "full" | "down_plus_balance" = "full", fund = 0) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG };
  pkg.content = {
    ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500,
    refundable: undefined, refundDaysBefore: undefined, processingFeePercent: undefined, ...content,
  };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  const admin = s.users.find((u) => u.role === "admin")!;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
  if (fund) s.travelFunds = [{ id: "tf_late", travelerId: ben.id, organizerId: pkg.organizerId, total: fund, amount: fund, expiresOn: "2030-01-01", sourceBookingId: "bk_old" }];
  const r = requestBooking(s, { packageId: PKG, travelerId: ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan, ...(fund ? { useFundId: "tf_late" } : {}) }, NOW);
  let st = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  st = submitReceipt(st, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
  const payId = st.payments.at(-1)!.id;
  return { st, id: r.bookingId, payId, ben: ben.id, admin: admin.id };
}
type X = ReturnType<typeof setup>;
const verifyAt = (x: X, n: number, st = x.st) => verifyReceipt(st, { paymentId: x.payId, adminId: x.admin, amountReceived: 2000 }, at(n));
const pay = (x: X, s: DbState) => s.payments.find((p) => p.id === x.payId)!;
const book = (x: X, s: DbState) => s.bookings.find((b) => b.id === x.id)!;
const view = (x: X, s: DbState) => lateReview(book(x, s), s.packages.find((p) => p.id === PKG)!.content, pay(x, s));

describe("a payment verified after departure", () => {
  it("is kept, marked for review, and never refunded automatically", () => {
    const x = setup();
    const s = verifyAt(x, 61);
    expect(pay(x, s).status).toBe("verified");
    expect(pay(x, s).lateReview).toMatchObject({ cause: "lakbay_late" });
    expect(pay(x, s).lateReview?.reviewedAt).toBeUndefined();
    expect(book(x, s).status).toBe("confirmed");
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
    expect(s.notifications.some((n) => n.body.includes("verified after departure") && s.users.find((u) => u.id === n.userId)?.role === "admin")).toBe(true);
    const mine = s.notifications.filter((n) => n.userId === x.ben)[0];
    expect(mine.body).toMatch(/under review/i);
    expect(mine.body).not.toMatch(/refunded in full/i);
  });

  it("is not flagged when verified before the start day", () => {
    const x = setup();
    expect(pay(x, verifyAt(x, 5)).lateReview).toBeUndefined();
  });

  it("is Lakbay's delay when the traveler sent it before the start day", () => {
    const x = setup();
    const v = view(x, verifyAt(x, 61));
    expect(v.late).toBe(true);
    expect(v.cause).toBe("lakbay_late");
    expect(v.submittedAt).toBe(NOW.toISOString());
  });

  it("is the traveler's delay when it was sent on or after the start day", () => {
    const x = setup();
    const st = structuredClone(x.st);
    st.payments.find((p) => p.id === x.payId)!.submittedAt = at(60.2).toISOString();
    const v = view(x, verifyAt(x, 61, st));
    expect(v.cause).toBe("traveler_late");
    expect(v.policy.kind).toBe("closed");
  });

  it("offers paid minus the fee when the policy was open at submission", () => {
    const x = setup();
    expect(view(x, verifyAt(x, 61)).policy).toEqual({ kind: "eligible", amount: refundAfterFee(2000, 10), fee: 200, percent: 10, deadline: null });
  });

  it("offers nothing when the booking is non-refundable", () => {
    const x = setup({ refundable: false });
    expect(view(x, verifyAt(x, 61)).policy.kind).toBe("non_refundable");
  });

  it("offers nothing when the window had closed by submission", () => {
    const x = setup({ refundDaysBefore: 70 });
    expect(view(x, verifyAt(x, 61)).policy.kind).toBe("closed");
  });
});

describe("deciding a late payment", () => {
  it("refund per policy records an admin refund after the fee, with notes, history and audit", () => {
    const x = setup();
    let s = verifyAt(x, 61);
    s = decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "Our delay" }, at(62));
    const rf = s.refunds.find((r) => r.bookingId === x.id)!;
    expect(rf).toMatchObject({ amount: 1800, origin: "admin", status: "approved", decisionNote: "Our delay" });
    expect(pay(x, s).lateReview).toMatchObject({ decision: "refund_per_policy", note: "Our delay", reviewedAt: at(62).toISOString() });
    expect(book(x, s).timeline.some((e) => e.kind === "refund_approved")).toBe(true);
    expect(s.audit!.some((a) => a.actorId === x.admin && a.ref === x.payId)).toBe(true);
    expect(s.notifications.filter((n) => n.userId === x.ben)[0].body).toContain("Our delay");
    // the usual last step: Lakbay records the money sent
    const done = recordRefund(s, { refundId: rf.id, actorId: x.admin, reference: "GC-1" }, at(63));
    expect(done.refunds.find((r) => r.id === rf.id)!.status).toBe("recorded");
  });

  it("no refund records the decision and opens no refund", () => {
    const x = setup();
    const s = decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "Policy" }, at(62));
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
    expect(pay(x, s).lateReview).toMatchObject({ decision: "no_refund", note: "Policy" });
    expect(s.notifications.filter((n) => n.userId === x.ben)[0].body).toContain("Policy");
  });

  it("refuses refund per policy when the policy gives nothing", () => {
    const x = setup({ refundable: false });
    expect(() => decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "x" }, at(62))).toThrow(/policy/i);
  });

  it("refuses a non-admin, a blank note, a second decision, and a payment that is not under review", () => {
    const x = setup();
    const s = verifyAt(x, 61);
    const go = (over: object, st = s) => () => decideLatePayment(st, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "ok", ...over }, at(62));
    expect(go({ adminId: x.ben })).toThrow(/administrator/i);
    expect(go({ note: "   " })).toThrow(/note/i);
    expect(go({}, decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "ok" }, at(62)))).toThrow(/already/i);
    expect(go({}, verifyAt(x, 5))).toThrow(/not waiting/i);
  });

  it("lists payments awaiting a decision, then decided ones", () => {
    const x = setup();
    let s = verifyAt(x, 61);
    expect(latePaymentsForAdmin(s).waiting.map((r) => r.payment.id)).toEqual([x.payId]);
    expect(latePaymentsForAdmin(s).waiting[0].booking.id).toBe(x.id);
    s = decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "ok" }, at(62));
    expect(latePaymentsForAdmin(s).waiting).toHaveLength(0);
    expect(latePaymentsForAdmin(s).decided.map((r) => r.payment.id)).toEqual([x.payId]);
  });
});

describe("a short payment verified after departure", () => {
  const partial = (x: X) => verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));

  it("is held for review: no 24-hour hold, no expiry, no automatic refund", () => {
    const x = setup();
    const s = partial(x);
    expect(pay(x, s).lateReview).toMatchObject({ cause: "lakbay_late" });
    expect(book(x, s).holdExpiresAt).toBeNull();
    const later = reconcile(s, at(64));
    expect(book(x, later).status).toBe("awaiting_payment");
    expect(later.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });

  it("is not cancelled for an unpaid balance while a review waits", () => {
    const x = setup();
    const st = verifyAt(x, 61);
    st.payments.find((p) => p.id === x.payId)!.amount = 500;
    expect(book(x, reconcile(st, at(70))).status).toBe("confirmed");
  });

  it("is decided together with every other payment verified after departure on the booking", () => {
    const x = setup();
    const st = partial(x);
    const p1 = pay(x, st);
    st.payments.push({ ...structuredClone(p1), id: "pay_two", amount: 1000, decidedAt: at(62).toISOString() });
    const row = latePaymentsForAdmin(st).waiting;
    expect(row).toHaveLength(1);
    expect(row[0].review.policy).toMatchObject({ kind: "eligible", amount: refundAfterFee(1500, 10) });
    const s = decideLatePayment(st, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(63));
    expect(s.refunds.find((r) => r.bookingId === x.id)!.amount).toBe(1350);
    expect(s.payments.filter((p) => p.bookingId === x.id).every((p) => p.lateReview?.reviewedAt)).toBe(true);
  });
});

describe("money limits on a late-payment refund", () => {
  it("refuses while another refund is open on the booking", () => {
    const x = setup();
    const st = verifyAt(x, 61);
    st.refunds.push({ id: "rf_open", bookingId: x.id, amount: 100, reason: "x", origin: "traveler", status: "requested", requestedAt: at(61).toISOString() });
    expect(() => decideLatePayment(st, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(62))).toThrow(/open/i);
  });

  it("is capped by what was not already refunded", () => {
    const x = setup();
    const st = verifyAt(x, 61);
    st.refunds.push({ id: "rf_done", bookingId: x.id, amount: 1700, reason: "x", origin: "organizer", status: "recorded", requestedAt: at(61).toISOString() });
    const s = decideLatePayment(st, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(62));
    expect(s.refunds.find((r) => r.id !== "rf_done")!.amount).toBe(300);
    expect(s.notifications[0].body).not.toMatch(/processing fee/i);
  });

  it("does not cancel a booking when recorded, and names the amount", () => {
    const x = setup({ });
    let s = decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(62));
    expect(s.notifications[0].body).toContain("1,800");
    s = recordRefund(s, { refundId: s.refunds.find((r) => r.bookingId === x.id)!.id, actorId: x.admin, reference: "G" }, at(63));
    expect(book(x, s).status).toBe("confirmed");
  });
});

describe("the start-day boundary and date changes", () => {
  it("counts the exact Manila midnight as the start day for submit and verify", () => {
    const x = setup();
    const start = startOfDay(day(60));
    const b = book(x, x.st);
    const c = x.st.packages.find((p) => p.id === PKG)!.content;
    const mk = (sub: Date) => ({ ...pay(x, x.st), submittedAt: sub.toISOString() });
    expect(lateReview(b, c, mk(new Date(start.getTime() - 1)), start).cause).toBe("lakbay_late");
    expect(lateReview(b, c, mk(start), start).cause).toBe("traveler_late");
    expect(lateReview(b, c, mk(NOW), start).late).toBe(true);
    expect(lateReview(b, c, mk(NOW), new Date(start.getTime() - 1)).late).toBe(false);
  });

  it("judges a day-limited window from the date before a date change", () => {
    const x = setup({ refundDaysBefore: 7 });
    const b = { ...book(x, x.st), dateChange: { status: "accepted", oldStart: day(10), oldEnd: day(12), newStart: day(60), newEnd: day(62) } } as never;
    const c = x.st.packages.find((p) => p.id === PKG)!.content;
    const p = { ...pay(x, x.st), submittedAt: at(5).toISOString() };
    expect(lateReview(b, c, p, at(61)).policy.kind).toBe("closed");
    expect(lateReview(book(x, x.st), c, p, at(61)).policy.kind).toBe("eligible");
  });
});

describe("after the decision", () => {
  const decide = (s: DbState, x: X, decision: "refund_per_policy" | "no_refund", when = 62) =>
    decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision, note: "Because" }, at(when));
  const short = (x: X) => verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));

  it.each(["refund_per_policy", "no_refund"] as const)("closes a booking that was still short (%s)", (d) => {
    const x = setup();
    const s = decide(short(x), x, d);
    expect(book(x, s).status).toBe("cancelled");
    expect(book(x, s).timeline.some((e) => e.kind === "cancelled")).toBe(true);
    const n = s.notifications.find((q) => q.userId === x.ben && q.title === "Booking closed")!;
    expect(n.body).toMatch(/started before it was fully paid/i);
    expect(n.body).toContain("Because");
    if (d === "refund_per_policy") expect(s.refunds.find((r) => r.bookingId === x.id)!.keepsBooking).toBeUndefined();
    expect(reconcile(s, at(70)).bookings.find((b) => b.id === x.id)!.status).toBe("cancelled");
  });

  const forfeitFlow = (d: "wait" | "refund_per_policy" | "no_refund") => {
    const x = setup({}, "down_plus_balance");
    let s = verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
    if (d === "refund_per_policy") {
      s = decide(s, x, d, 61.1);
      s = recordRefund(s, { refundId: s.refunds.find((r) => r.bookingId === x.id)!.id, actorId: x.admin, reference: "G" }, at(61.2));
    } else if (d === "no_refund") s = decide(s, x, d, 61.1);
    // Still inside the trip days, so only the forfeit and overdue paths can act: the balance date and forfeit day are long past.
    return { x, s: reconcile(s, at(61.5)) };
  };
  it.each(["wait", "refund_per_policy", "no_refund"] as const)("never forfeits a reviewed down payment (%s)", (d) => {
    const { x, s } = forfeitFlow(d);
    expect(book(x, s).status).toBe("confirmed");
    expect(s.notifications.filter((n) => n.userId === x.ben).some((n) => /not refundable/i.test(n.body))).toBe(false);
    expect(book(x, s).overdueNotifiedAt).toBeUndefined();
  });

  it.each(["wait", "refund_per_policy", "no_refund"] as const)("after the trip ended with the balance unpaid never gets the overdue cancellation (%s)", (d) => {
    const x = setup({}, "down_plus_balance");
    let s = verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
    if (d !== "wait") s = decide(s, x, d, 61.1);
    if (d === "refund_per_policy") s = recordRefund(s, { refundId: s.refunds.find((r) => r.bookingId === x.id)!.id, actorId: x.admin, reference: "G" }, at(61.2));
    s = reconcile(s, at(64));
    const b = book(x, s);
    expect(b.status).toBe(d === "wait" ? "confirmed" : "completed");
    expect(b.cancelKind).toBeUndefined();
    expect(b.timeline.some((e) => e.kind === "overdue")).toBe(false);
    expect(s.notifications.filter((n) => n.userId === x.ben).some((n) => /balance unpaid|not refundable/i.test(n.body))).toBe(false);
  });

  it("widening the open refund drops keepsBooking", () => {
    const x = setup();
    let s = decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(61.2));
    expect(s.refunds.find((r) => r.bookingId === x.id)!.keepsBooking).toBe(true);
    s = cancelDeparture(s, { packageId: PKG, organizerId: s.packages.find((p) => p.id === PKG)!.organizerId, reason: "Boat" }, at(61.4));
    const rf = s.refunds.find((r) => r.bookingId === x.id)!;
    expect(rf.amount).toBe(2000);
    expect(rf.keepsBooking).toBeUndefined();
  });
});

describe("a review with payments of different causes", () => {
  it("counts only the payments the policy covers, each judged on its own", () => {
    const x = setup();
    const st = verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
    const p1 = pay(x, st);
    st.payments.push({ ...structuredClone(p1), id: "pay_two", amount: 1500, submittedAt: startOfDay(day(60)).toISOString(), decidedAt: at(62).toISOString(), lateReview: { cause: "traveler_late" } });
    const r = latePaymentsForAdmin(st).waiting[0].review;
    expect(r.items.map((i) => [i.paymentId, i.cause, i.policy.kind])).toEqual([[x.payId, "lakbay_late", "eligible"], ["pay_two", "traveler_late", "closed"]]);
    expect(r.policy).toMatchObject({ kind: "eligible", amount: refundAfterFee(500, 10) });
    const s = decideLatePayment(st, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(63));
    expect(s.refunds.find((q) => q.bookingId === x.id)!.amount).toBe(450);
  });
});

describe("round 4: payments sent while a review waits", () => {
  const shortA = (x: X) => verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
  const decide = (s: DbState, x: X, decision: "refund_per_policy" | "no_refund", when = 62) =>
    decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision, note: "Because" }, at(when));
  /** Receipt B for the rest, already waiting to be checked (as it could be before payments were blocked). */
  const waitingB = (x: X, s: DbState) => {
    const st = structuredClone(s);
    st.payments.push({ ...structuredClone(pay(x, st)), id: "pay_b", amount: 1500, status: "submitted", referenceNumber: "REFB", decidedAt: undefined, lateReview: undefined, submittedAt: at(61.05).toISOString() });
    return st;
  };

  it("refuses a new receipt while a review waits", () => {
    const x = setup();
    expect(() => submitReceipt(shortA(x), { bookingId: x.id, travelerId: x.ben, method: "gcash", referenceNumber: "REFB", receiptName: "b.png", receiptData: null }, at(61.1))).toThrow(/deciding/i);
  });

  it.each(["refund_per_policy", "no_refund"] as const)("refuses the decision while a receipt on the booking waits to be checked (%s)", (d) => {
    const x = setup();
    expect(() => decide(waitingB(x, shortA(x)), x, d)).toThrow(/waiting to be checked/i);
  });

  it("decides once the waiting receipt is checked, covering it too", () => {
    const x = setup();
    let s = verifyReceipt(waitingB(x, shortA(x)), { paymentId: "pay_b", adminId: x.admin, amountReceived: 1500 }, at(61.2));
    s = decide(s, x, "no_refund");
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
    expect(s.payments.filter((p) => p.bookingId === x.id).every((p) => p.lateReview?.decision === "no_refund")).toBe(true);
  });

  it.each(["refund_per_policy", "no_refund"] as const)("a booking closed by the decision is never treated as a late receipt (%s)", (d) => {
    const x = setup();
    const s = decide(shortA(x), x, d);
    expect(book(x, s).cancelKind).toBe("late_review");
    const before = structuredClone(s.refunds);
    expect(() => verifyReceipt(waitingB(x, s), { paymentId: "pay_b", adminId: x.admin, amountReceived: 1500 }, at(63))).toThrow(/no longer active/i);
    expect(s.refunds).toEqual(before);
  });
});

describe("round 4: a reviewed booking is never overdue", () => {
  /** Down payment checked after departure: confirmed, balance unpaid, due date and grace long past. */
  const flow = (d: "wait" | "no_refund") => {
    const x = setup({}, "down_plus_balance");
    let s = verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
    if (d === "no_refund") s = decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "Because" }, at(61.1));
    s.demoOffsetMs = at(61.5).getTime() - Date.now();
    return { x, s };
  };

  it("would be overdue without the review (the path is reached)", () => {
    const { x, s } = flow("wait");
    const payments = s.payments.filter((p) => p.bookingId === x.id).map((p) => ({ ...p, lateReview: undefined }));
    expect(book(x, s).status).toBe("confirmed");
    expect(canOrganizerCancelOverdue(book(x, s), payments, at(61.5))).toBe(true);
  });

  it.each(["wait", "no_refund"] as const)("is not overdue, not listed as overdue, and cannot be cancelled for it (%s)", (d) => {
    const { x, s } = flow(d);
    const payments = s.payments.filter((p) => p.bookingId === x.id);
    expect(isOverdue(book(x, s), payments, at(61.5))).toBe(false);
    expect(canOrganizerCancelOverdue(book(x, s), payments, at(61.5))).toBe(false);
    const v = bookingView(s, x.id)!;
    expect(v.overdue).toBe(false);
    expect(v.organizerMayCancelOverdue).toBe(false);
    const org = s.packages.find((p) => p.id === PKG)!.organizerId;
    expect(() => cancelOverdueBooking(s, { bookingId: x.id, organizerId: org, reason: "Unpaid" }, at(61.5))).toThrow(/overdue/i);
  });
});

describe("round 4: closing on a decision", () => {
  const short = (x: X) => verifyReceipt(x.st, { paymentId: x.payId, adminId: x.admin, amountReceived: 500 }, at(61));
  const decide = (s: DbState, x: X, decision: "refund_per_policy" | "no_refund") =>
    decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision, note: "Because" }, at(62));

  it.each(["refund_per_policy", "no_refund"] as const)("gives the travel fund back, and refunds only cash (%s)", (d) => {
    const x = setup({}, "full", 300);
    const st = short(x);
    expect(st.travelFunds![0].amount).toBe(0);
    const s = decide(st, x, d);
    expect(book(x, s).status).toBe("cancelled");
    expect(s.travelFunds![0].amount).toBe(300);
    expect(s.payments.find((p) => p.bookingId === x.id && p.method === "fund")!.status).toBe("rejected");
    const rf = s.refunds.find((r) => r.bookingId === x.id);
    if (d === "refund_per_policy") expect(rf!.amount).toBe(450);
    else expect(rf).toBeUndefined();
    const n = s.notifications.find((q) => q.userId === x.ben && q.title === "Booking closed")!;
    expect(n.body).toMatch(/₱300 .*travel fund/);
  });

  it.each(["refund_per_policy", "no_refund"] as const)("sends the traveler one notice (%s)", (d) => {
    const x = setup();
    const st = short(x);
    const s = decide(st, x, d);
    const mine = (q: DbState) => q.notifications.filter((n) => n.userId === x.ben);
    expect(mine(s).length - mine(st).length).toBe(1);
    const n = mine(s).find((q) => q.title === "Booking closed")!;
    expect(n.body).toContain("Because");
    expect(n.body).toMatch(d === "no_refund" ? /no refund/i : /450/);
  });
});

describe("next action while a late payment waits for review", () => {
  it("says Lakbay is reviewing, not pay (short booking and down-payment balance)", () => {
    const short = setup({}, "down_plus_balance");
    const s1 = verifyReceipt(short.st, { paymentId: short.payId, adminId: short.admin, amountReceived: 500 }, at(61));
    expect(pay(short, s1).lateReview).toBeDefined();
    const a = bookingView(s1, short.id)!.nextAction;
    expect(a.label).toBe("Lakbay is reviewing a payment");
    expect(a.waitingOn).toBe("lakbay");
    expect(a.href).toBeUndefined();
    const x = setup();
    const s2 = verifyAt(x, 61);
    expect(bookingView(s2, x.id)!.nextAction.label).toBe("Lakbay is reviewing a payment");
  });
  it("goes back to normal once decided", () => {
    const x = setup();
    const s = decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "late" }, at(62));
    expect(bookingView(s, x.id)!.nextAction.label).not.toBe("Lakbay is reviewing a payment");
  });
});

describe("final fixes: a waiting review holds the money and the next payment", () => {
  it("refuses to release the payout while a review waits, and allows it once decided", () => {
    const x = setup();
    const s = verifyAt(x, 61);
    expect(releaseRefusal(s, x.id, at(61.5))).toMatch(/late payment.*review/i);
    const d = decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "ok" }, at(61.6));
    expect(releaseRefusal(d, x.id, at(61.7))).toBeNull();
  });

  it("asks for no next payment while a review waits (short booking and down-payment balance)", () => {
    const short = setup();
    const s1 = verifyReceipt(short.st, { paymentId: short.payId, adminId: short.admin, amountReceived: 500 }, at(61));
    expect(bookingView(s1, short.id)!.nextRequired).toBeNull();
    expect(bookingView(s1, short.id)!.lateReviewWaiting).toBe(true);
    const down = setup({}, "down_plus_balance");
    const s2 = verifyReceipt(down.st, { paymentId: down.payId, adminId: down.admin, amountReceived: 500 }, at(61));
    expect(book(down, s2).status).toBe("confirmed");
    expect(bookingView(s2, down.id)!.nextRequired).toBeNull();
    const d = decideLatePayment(s2, { paymentId: down.payId, adminId: down.admin, decision: "no_refund", note: "ok" }, at(62));
    expect(bookingView(d, down.id)!.lateReviewWaiting).toBe(false);
  });

  it("counts a waiting late payment as Lakbay's refund work", () => {
    const x = setup();
    expect(adminRefundWork(x.st).count).toBe(0);
    const s = verifyAt(x, 61);
    expect(adminRefundWork(s)).toMatchObject({ count: 1, late: 1, refunds: 0 });
    const d = decideLatePayment(s, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "ok" }, at(62));
    expect(adminRefundWork(d)).toMatchObject({ count: 1, late: 0, refunds: 1 });
  });

  it("points the audit row of a decision at its booking", () => {
    const x = setup();
    const s = decideLatePayment(verifyAt(x, 61), { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "ok" }, at(62));
    const row = auditTrail(s).find((r) => r.action === "Decided a late payment: no refund")!;
    expect(row).toMatchObject({ record: "booking", ref: x.id });
  });
});
