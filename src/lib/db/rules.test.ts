import { describe, expect, it } from "vitest";
import {
  requestRefund,
  rescheduleDeparture,
  respondToDateChange,
  cancelBooking,
  reconcile,
  rejectReceipt,
  requestBooking,
  submitReceipt,
  verifyReceipt,
} from "./actions";
import { bookingBalance, HOLD_MS, bookingTotal, canOrganizerCancelOverdue, endOfDay, GRACE_MS, isOverdue, refundEligibility, slotsLeft } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import { RuleError, type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

function request(s: DbState, pkg: string, names: string[], plan: "full" | "down_plus_balance" = "down_plus_balance") {
  return requestBooking(s, { packageId: pkg, travelerId: "u_ben", travelerNames: names, travelerBirthdates: names.map(() => "1995-01-01"), plan }, NOW);
}
const receipt = (s: DbState, bookingId: string, at = NOW) =>
  submitReceipt(s, { bookingId, travelerId: "u_ben", method: "gcash", referenceNumber: "REF1", receiptName: "r.jpg", receiptData: null }, at);

describe("slots", () => {
  it("shows a full trip as full and refuses requests", () => {
    const s = fresh();
    const moalboal = s.packages.find((p) => p.id === "pk_moalboal")!;
    expect(slotsLeft(moalboal, s.bookings, s.payments)).toBe(0);
    expect(() => request(s, "pk_moalboal", ["Zed One"])).toThrow(/full/i);
  });

  it("never oversells: a booking larger than the slots left is refused, and a paid one takes its slots", () => {
    const s = fresh();
    const batanes = () => s.packages.find((p) => p.id === "pk_batanes")!;
    // Ana's unpaid Batanes booking (its receipt was rejected) takes no slot.
    const left = slotsLeft(batanes(), s.bookings, s.payments);
    expect(left).toBe(3);
    expect(() => request(s, "pk_batanes", ["A One", "B Two", "C Three", "D Four"])).toThrow(RuleError);
    const { state, bookingId } = request(s, "pk_batanes", ["A One", "B Two", "C Three"]);
    expect(slotsLeft(batanes(), state.bookings, state.payments)).toBe(3);
    const paid = receipt(state, bookingId);
    expect(slotsLeft(batanes(), paid.bookings, paid.payments)).toBe(0);
    expect(() => request(paid, "pk_batanes", ["E Five"])).toThrow(/full/i);
  });

  it("requires 1-4 seats and every full name", () => {
    const s = fresh();
    expect(() => request(s, "pk_pulag", [])).toThrow();
    expect(() => request(s, "pk_pulag", ["A One", "B Two", "C Three", "D Four", "E Five"])).toThrow();
    expect(() => request(s, "pk_pulag", ["Ben Lim", " "])).toThrow(/full name/i);
  });
});

describe("booking path", () => {
  it("book → receipt → verify → confirmed, with no approval step", () => {
    let s = fresh();
    const { state, bookingId } = request(s, "pk_pulag", ["Ben Lim", "Ria Lim"], "down_plus_balance");
    s = state;
    let b = s.bookings.find((x) => x.id === bookingId)!;
    expect(b.status).toBe("awaiting_payment");
    expect(b.seats).toBe(2);
    expect(bookingTotal(b)).toBe(3300 * 2);
    expect(bookingView(s, bookingId)!.nextAction.kind).toBe("pay");

    s = receipt(s, bookingId);
    const pay = s.payments.find((p) => p.bookingId === bookingId)!;
    expect(pay.kind).toBe("down");
    expect(pay.amount).toBe(1000 * 2);
    expect(s.bookings.find((x) => x.id === bookingId)!.paymentStatus).toBe("receipt_submitted");

    s = verifyReceipt(s, { paymentId: pay.id, adminId: "u_admin", amountReceived: s.payments.find((q) => q.id === pay.id)!.amount }, NOW);
    b = s.bookings.find((x) => x.id === bookingId)!;
    expect(b.status).toBe("confirmed");
    expect(b.paymentStatus).toBe("partially_paid");
  });

  it("pay in full confirms on the full amount", () => {
    let s = fresh();
    const r = request(s, "pk_pulag", ["Ben Lim"], "full");
    s = r.state;
    s = receipt(s, r.bookingId);
    const pay = s.payments.find((p) => p.bookingId === r.bookingId)!;
    expect(pay.kind).toBe("full");
    s = verifyReceipt(s, { paymentId: pay.id, adminId: "u_admin", amountReceived: s.payments.find((q) => q.id === pay.id)!.amount }, NOW);
    const b = s.bookings.find((x) => x.id === r.bookingId)!;
    expect(b.status).toBe("confirmed");
    expect(b.paymentStatus).toBe("fully_paid");
  });

  it("price changes do not touch an existing booking", () => {
    let s = fresh();
    const r = request(s, "pk_pulag", ["Ben Lim"]);
    s = r.state;
    s.packages.find((p) => p.id === "pk_pulag")!.content.pricePerSeat = 9999;
    expect(s.bookings.find((x) => x.id === r.bookingId)!.pricePerSeat).toBe(3300);
  });
});

describe("holds", () => {
  it("expires a booking with no payment after 24h; it never took a slot", () => {
    let s = fresh();
    const r = request(s, "pk_pulag", ["Ben Lim"]);
    const before = slotsLeft(r.state.packages.find((p) => p.id === "pk_pulag")!, r.state.bookings, r.state.payments);
    s = reconcile(r.state, new Date(NOW.getTime() + HOLD_MS + 1000));
    const b = s.bookings.find((x) => x.id === r.bookingId)!;
    expect(b.status).toBe("expired");
    expect(b.timeline.at(-1)!.note).toMatch(/no payment arrived within 24 hours/i);
    expect(slotsLeft(s.packages.find((p) => p.id === "pk_pulag")!, s.bookings, s.payments)).toBe(before);
  });

  it("a submitted receipt stops the clock; a rejected one restarts it", () => {
    let s = fresh();
    const r = request(s, "pk_pulag", ["Ben Lim"]);
    s = r.state;
    s = receipt(s, r.bookingId);
    expect(s.bookings.find((x) => x.id === r.bookingId)!.holdExpiresAt).toBeNull();
    // 3 days later the booking is still alive.
    s = reconcile(s, hours(72));
    expect(s.bookings.find((x) => x.id === r.bookingId)!.status).toBe("awaiting_payment");

    const pay = s.payments.find((p) => p.bookingId === r.bookingId)!;
    s = rejectReceipt(s, { paymentId: pay.id, adminId: "u_admin", reason: "Blurry" }, hours(72));
    const b = s.bookings.find((x) => x.id === r.bookingId)!;
    expect(b.paymentStatus).toBe("receipt_rejected");
    expect(new Date(b.holdExpiresAt!).getTime()).toBe(hours(72).getTime() + HOLD_MS);

    // Re-upload works and stops the clock again.
    s = receipt(s, r.bookingId, hours(73));
    expect(s.bookings.find((x) => x.id === r.bookingId)!.holdExpiresAt).toBeNull();
  });

  it("requires a reason to reject a receipt", () => {
    let s = fresh();
    const r = request(s, "pk_pulag", ["Ben Lim"]);
    s = r.state;
    s = receipt(s, r.bookingId);
    const pay = s.payments.find((p) => p.bookingId === r.bookingId)!;
    expect(() => rejectReceipt(s, { paymentId: pay.id, adminId: "u_admin", reason: "" }, NOW)).toThrow();
  });
});

describe("cancel", () => {
  it("lets a traveler cancel an unpaid booking at once", () => {
    const r = request(fresh(), "pk_pulag", ["Ben Lim"]);
    const s = cancelBooking(r.state, { bookingId: r.bookingId, travelerId: "u_ben" }, NOW);
    expect(s.bookings.find((x) => x.id === r.bookingId)!.status).toBe("cancelled");
  });

  it("blocks cancelling a booking with money paid (refund path instead)", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    expect(() => cancelBooking(s, { bookingId: ana.id, travelerId: "u_ana" }, NOW)).toThrow(/refund/i);
  });
});

describe("completion and overdue", () => {
  it("completes a confirmed booking after the trip end date", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const pkg = s.packages.find((p) => p.id === ana.packageId)!;
    const after = new Date(endOfDay(pkg.content.endDate).getTime() + 60_000);
    // Only a fully paid booking completes: pay the rest first.
    s.payments.push({ ...s.payments.find((p) => p.bookingId === ana.id && p.status === "verified")!, id: "pay_rest", amount: bookingBalance(ana) });
    const next = reconcile(s, after);
    expect(next.bookings.find((b) => b.id === ana.id)!.status).toBe("completed");
  });

  it("marks an unpaid balance overdue after the due date, notifies once, never auto-cancels", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const due = endOfDay(ana.balanceDueDate);
    const payments = s.payments.filter((p) => p.bookingId === ana.id);
    expect(isOverdue(ana, payments, new Date(due.getTime() - 1000))).toBe(false);
    const late = new Date(due.getTime() + 60_000);
    expect(isOverdue(ana, payments, late)).toBe(true);

    const overdueCount = (st: DbState) => st.notifications.filter((n) => n.title === "Balance overdue").length;
    const r1 = reconcile(s, late);
    const r2 = reconcile(r1, new Date(late.getTime() + 1000));
    expect(overdueCount(r1)).toBe(2); // traveler + organizer, once
    expect(overdueCount(r2)).toBe(2);
    expect(r2.bookings.find((b) => b.id === ana.id)!.status).toBe("confirmed");
  });

  it("lets the organizer cancel only after the 3-day grace", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const payments = s.payments.filter((p) => p.bookingId === ana.id);
    const due = endOfDay(ana.balanceDueDate).getTime();
    expect(canOrganizerCancelOverdue(ana, payments, new Date(due + GRACE_MS - 1000))).toBe(false);
    expect(canOrganizerCancelOverdue(ana, payments, new Date(due + GRACE_MS + 1000))).toBe(true);
  });
});

describe("views", () => {
  it("derives the next action for the rejected-receipt booking", () => {
    const s = fresh();
    const b = s.bookings.find((x) => x.packageId === "pk_batanes" && x.travelerId === "u_ana")!;
    const v = bookingView(s, b.id)!;
    expect(b.paymentStatus).toBe("receipt_rejected");
    expect(v.nextAction.kind).toBe("reupload");
    expect(v.canTravelerCancel).toBe(true);
  });
});

describe("refund request", () => {
  it("lets a traveler with verified money request a refund for the amount paid less the fee", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const next = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Change of plans" }, NOW);
    const rf = next.refunds.find((r) => r.bookingId === ana.id)!;
    expect(rf.status).toBe("requested");
    expect(rf.amount).toBe(Math.round(ana.downPaymentPerSeat * ana.seats * 0.9));
    expect(next.bookings.find((b) => b.id === ana.id)!.paymentStatus).toBe("refund_requested");
    expect(() => requestRefund(next, { bookingId: ana.id, travelerId: "u_ana", reason: "again" }, NOW)).toThrow(/already open/i);
    expect(bookingView(next, ana.id)!.nextAction.kind).toBe("refund_pending");
  });

  it("refuses with no money paid, no reason, or someone else's booking", () => {
    const s = fresh();
    const unpaid = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "awaiting_payment")!;
    expect(() => requestRefund(s, { bookingId: unpaid.id, travelerId: "u_ana", reason: "x" }, NOW)).toThrow();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    expect(() => requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: " " }, NOW)).toThrow(/why/i);
    expect(() => requestRefund(s, { bookingId: ana.id, travelerId: "u_ben", reason: "x" }, NOW)).toThrow(/not your/i);
  });
});

describe("refund eligibility by package terms", () => {
  const base = fresh().packages[0].content;
  const at = (days: number) => new Date(new Date(`${base.startDate}T00:00:00+08:00`).getTime() - days * 86_400_000);

  it("is non-refundable when the package says so, whenever you ask", () => {
    expect(refundEligibility({ ...base, refundable: false }, at(60)).kind).toBe("non_refundable");
  });

  it("is eligible until N days before departure, then closed", () => {
    const c = { ...base, refundable: true, refundDaysBefore: 30 };
    expect(refundEligibility(c, at(45))).toMatchObject({ kind: "eligible" });
    expect(refundEligibility(c, at(30.5))).toMatchObject({ kind: "eligible" });
    expect(refundEligibility(c, at(20)).kind).toBe("closed");
  });

  it("closes on departure day even with a 0-day window, with the day before as the deadline", () => {
    const c = { ...base, refundable: true, refundDaysBefore: 0 };
    const dayBefore = new Date(`${base.startDate}T00:00:00Z`);
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
    const last = dayBefore.toISOString().slice(0, 10);
    expect(refundEligibility(c, at(0.001))).toEqual({ kind: "eligible", deadline: last });
    expect(refundEligibility(c, at(0))).toEqual({ kind: "closed", deadline: last });
    expect(refundEligibility(c, new Date(`${base.startDate}T08:00:00+08:00`))).toEqual({ kind: "closed", deadline: last });
  });

  it("is eligible any time when no window is set (older packages)", () => {
    const legacy = { ...base };
    delete legacy.refundable;
    delete legacy.refundDaysBefore;
    expect(refundEligibility(legacy, at(1))).toEqual({ kind: "eligible", deadline: null });
  });

  it("requestRefund refuses a non-refundable package and a closed window, and accepts an open one (booking saved before terms were snapshotted)", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const setTerms = (terms: object) => {
      const c = structuredClone(s);
      delete c.bookings.find((b) => b.id === ana.id)!.refundTerms; // older booking: falls back to the package
      const pkg = c.packages.find((p) => p.id === ana.packageId)!;
      Object.assign(pkg.content, { refundable: undefined, refundDaysBefore: undefined }, terms);
      return c;
    };
    const ask = (c: DbState) => requestRefund(c, { bookingId: ana.id, travelerId: "u_ana", reason: "Change of plans" }, NOW);
    expect(() => ask(setTerms({ refundable: false }))).toThrow(/non-refundable/i);
    expect(() => ask(setTerms({ refundable: true, refundDaysBefore: 9999 }))).toThrow(/window/i);
    expect(ask(setTerms({ refundable: true, refundDaysBefore: 0 })).refunds.some((r) => r.bookingId === ana.id)).toBe(true);
  });
});

describe("organizer reschedule (natural disaster)", () => {
  const bookedPkg = (s: DbState) => {
    const b = s.bookings.find((x) => x.status === "confirmed" && s.packages.find((p) => p.id === x.packageId)?.status === "published")!;
    return { b, pkg: s.packages.find((p) => p.id === b.packageId)! };
  };
  const plus = (date: string, d: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + d * 86_400_000).toISOString().slice(0, 10);

  it("moves the dates at once, shifts the balance due date, and asks each booked traveler", () => {
    const s = fresh();
    const { b, pkg } = bookedPkg(s);
    const c = pkg.content;
    const next = rescheduleDeparture(s, { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(c.startDate, 30), endDate: plus(c.endDate, 30), reason: "Typhoon" }, NOW);
    const after = next.packages.find((p) => p.id === pkg.id)!;
    expect(after.content.startDate).toBe(plus(c.startDate, 30));
    expect(after.content.balanceDueDate).toBe(plus(c.balanceDueDate, 30));
    expect(after.pendingEdit).toBeNull();
    const nb = next.bookings.find((x) => x.id === b.id)!;
    expect(nb.dateChange).toMatchObject({ status: "open", reason: "Typhoon", oldStart: c.startDate, newStart: plus(c.startDate, 30) });
    expect(next.notifications.some((n) => n.userId === b.travelerId && /dates changed/i.test(n.title))).toBe(true);
  });

  it("lets a traveler accept, or decline with a full refund of what they paid", () => {
    const s = fresh();
    const { b, pkg } = bookedPkg(s);
    const c = pkg.content;
    const moved = rescheduleDeparture(s, { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(c.startDate, 30), endDate: plus(c.endDate, 30), reason: "Typhoon" }, NOW);
    const accepted = respondToDateChange(moved, { bookingId: b.id, travelerId: b.travelerId, accept: true }, NOW);
    expect(accepted.bookings.find((x) => x.id === b.id)!.balanceDueDate).toBe(plus(c.balanceDueDate, 30));
    const declined = respondToDateChange(moved, { bookingId: b.id, travelerId: b.travelerId, accept: false }, NOW);
    expect(declined.bookings.find((x) => x.id === b.id)!.status).toBe("cancelled");
    expect(declined.refunds.find((r) => r.bookingId === b.id)?.status).toBe("organizer_approved");
  });

  it("needs a reason, valid future dates, different dates, and the organizer's own live trip", () => {
    const s = fresh();
    const { pkg } = bookedPkg(s);
    const c = pkg.content;
    const go = (o: object, who = pkg.organizerId) => () =>
      rescheduleDeparture(s, { packageId: pkg.id, organizerId: who, startDate: plus(c.startDate, 10), endDate: plus(c.endDate, 10), reason: "Typhoon", ...o }, NOW);
    expect(go({ reason: " " })).toThrow(/reason/i);
    expect(go({ endDate: plus(c.startDate, 5) })).toThrow(/before the start/i);
    expect(go({ startDate: "2026-11-01", endDate: "2026-11-03" })).toThrow(/future/i);
    expect(go({ startDate: c.startDate, endDate: c.endDate })).toThrow(/current dates/i);
    expect(go({}, "u_ben")).toThrow();
  });
});
