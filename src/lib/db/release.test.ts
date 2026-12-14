import { describe, expect, it } from "vitest";
import { createReport, releaseSeat, resolveReport } from "./actions";
import { travelerReports } from "./phase5-selectors";
import { slotsLeft, startOfDay } from "./rules";
import { bookingView } from "./selectors";
import { createSeed } from "./seed";
import { RuleError, type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const CARA = "u_cara";
const ADMIN = "u_admin";

/** Cara's fully paid booking on Batanes, a non-refundable package. */
const caraBatanes = (s: DbState) => s.bookings.find((b) => b.travelerId === CARA && b.packageId === "pk_batanes" && b.status === "confirmed")!;
const pkgOf = (s: DbState, id: string) => s.packages.find((p) => p.id === id)!;
const release = (s: DbState, bookingId: string, travelerId = CARA, at = NOW) => releaseSeat(s, { bookingId, travelerId, reason: "Can't get leave" }, at);

describe("releaseSeat: give up a paid seat that has no refund", () => {
  it("cancels the booking, keeps its paid seats off sale, opens no refund, logs it and tells the organizer", () => {
    const s = fresh();
    const b = caraBatanes(s);
    const pkg = pkgOf(s, b.packageId);
    const before = slotsLeft(pkg, s.bookings, s.payments);
    const n = release(s, b.id);
    const after = n.bookings.find((x) => x.id === b.id)!;
    expect(after.status).toBe("cancelled");
    expect(after.cancelKind).toBe("traveler");
    expect(after.reason).toBe("Can't get leave");
    expect(n.refunds.filter((r) => r.bookingId === b.id)).toHaveLength(0);
    expect(after.timeline[after.timeline.length - 1]).toMatchObject({ kind: "cancelled", actor: "traveler" });
    expect(after.seatsKept).toBe(true);
    expect(slotsLeft(pkgOf(n, b.packageId), n.bookings, n.payments)).toBe(before);
    expect(n.notifications.some((x) => x.userId === pkg.organizerId && /gave up/i.test(x.title + x.body))).toBe(true);
    // verified payments stay on record: the money was paid
    expect(n.payments.filter((p) => p.bookingId === b.id && p.status === "verified").length).toBeGreaterThan(0);
  });

  it("also works once a refundable package's window has closed", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const start = pkgOf(s, ana.packageId).content.startDate;
    const afterWindow = new Date(startOfDay(start).getTime() - 2 * 24 * 60 * 60 * 1000); // 14-day window long gone
    const n = release(s, ana.id, "u_ana", afterWindow);
    expect(n.bookings.find((x) => x.id === ana.id)!.status).toBe("cancelled");
  });

  it("refuses someone else's booking", () => {
    const s = fresh();
    expect(() => release(s, caraBatanes(s).id, "u_ana")).toThrow(RuleError);
  });

  it("refuses a booking that is not confirmed", () => {
    const s = fresh();
    const b = caraBatanes(s);
    b.status = "awaiting_payment";
    expect(() => release(s, b.id)).toThrow(/confirmed/i);
  });

  it("refuses when no money is verified", () => {
    const s = fresh();
    const b = caraBatanes(s);
    for (const p of s.payments.filter((x) => x.bookingId === b.id)) p.status = "rejected";
    expect(() => release(s, b.id)).toThrow(/nothing has been paid/i);
  });

  it("refuses while the booking can still be cancelled for credit", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    expect(() => release(s, ana.id, "u_ana")).toThrow(/Lakbay credit/i);
  });

  it("refuses once the trip has started", () => {
    const s = fresh();
    const b = caraBatanes(s);
    expect(() => release(s, b.id, CARA, startOfDay(pkgOf(s, b.packageId).content.startDate))).toThrow(/started/i);
  });

  it("refuses while a receipt is being checked", () => {
    const s = fresh();
    const b = caraBatanes(s);
    s.payments.push({ id: "pay_x", bookingId: b.id, kind: "balance", amount: 1, method: "gcash", referenceNumber: "REF1", receiptName: "r.jpg", receiptData: null, status: "submitted", submittedAt: NOW.toISOString() });
    expect(() => release(s, b.id)).toThrow(/receipt/i);
  });

  it("refuses while a refund is open", () => {
    const s = fresh();
    const b = caraBatanes(s);
    s.refunds.push({ id: "rf_x", bookingId: b.id, amount: 100, reason: "x", origin: "organizer", status: "approved", requestedAt: NOW.toISOString() });
    expect(() => release(s, b.id)).toThrow(/refund is open/i);
  });

  it("refuses while a date change waits for an answer", () => {
    const s = fresh();
    const b = caraBatanes(s);
    b.dateChange = { oldStart: "2026-12-20", oldEnd: "2026-12-23", newStart: "2027-01-10", newEnd: "2027-01-13", offeredAt: NOW.toISOString(), status: "open" };
    expect(() => release(s, b.id)).toThrow(/dates changed/i);
  });
});

describe("bookingView after a seat is given up", () => {
  it("marks the booking as given up and owes nothing more on a part-paid booking", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!; // down payment only
    const start = pkgOf(s, ana.packageId).content.startDate;
    const before = bookingView(s, ana.id)!;
    expect(before.seatGivenUp).toBe(false);
    expect(before.remaining).toBeGreaterThan(0);
    const n = release(s, ana.id, "u_ana", new Date(startOfDay(start).getTime() - 2 * 24 * 60 * 60 * 1000));
    const v = bookingView(n, ana.id)!;
    expect(v.seatGivenUp).toBe(true);
    expect(v.paid).toBe(before.paid);
    expect(v.remaining).toBe(0);
  });

  it("leaves other cancelled bookings as they were", () => {
    const s = fresh();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    ana.status = "cancelled";
    ana.cancelKind = "overdue";
    const v = bookingView(s, ana.id)!;
    expect(v.seatGivenUp).toBe(false);
    expect(v.remaining).toBeGreaterThan(0);
  });
});

describe("travelerReports: what the traveler sees about reports on their booking", () => {
  const ORG_REASON = "The joiner was rude to the guide and the boatman.";

  it("shows the traveler's own reports in full", () => {
    let s = fresh();
    const b = caraBatanes(s);
    s = createReport(s, { reporterId: CARA, bookingId: b.id, reason: "The organizer has not answered me." }, NOW);
    const rows = travelerReports(s, b.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ own: true, report: { reason: "The organizer has not answered me." } });
  });

  it("hides an organizer-filed report while it is open, then shows only the resolution and when", () => {
    let s = fresh();
    const b = caraBatanes(s);
    const org = pkgOf(s, b.packageId).organizerId;
    s = createReport(s, { reporterId: org, bookingId: b.id, reason: ORG_REASON }, NOW);
    expect(travelerReports(s, b.id)).toEqual([]);
    const rp = s.reports.find((r) => r.reporterId === org)!;
    s = resolveReport(s, { adminId: ADMIN, reportId: rp.id, resolution: "Spoke to both sides; no further action." }, NOW);
    const rows = travelerReports(s, b.id);
    expect(rows).toEqual([{ own: false, id: rp.id, resolution: "Spoke to both sides; no further action.", resolvedAt: NOW.toISOString() }]);
    expect(JSON.stringify(rows)).not.toContain(ORG_REASON);
  });
});
