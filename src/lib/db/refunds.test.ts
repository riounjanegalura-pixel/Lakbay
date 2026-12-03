import { describe, expect, it } from "vitest";
import {
  approveBooking,
  approvePackage,
  approveRefund,
  cancelDeparture,
  cancelOverdueBooking,
  createReport,
  requestBooking,
  requestRefund,
  rescheduleDeparture,
  respondToDateChange,
  savePackage,
  submitReceipt,
  verifyReceipt,
} from "./actions";
import { GRACE_MS, bookingTerms, endOfDay, missingForPublish, refundEligibility, startOfDay } from "./rules";
import { createSeed } from "./seed";
import { RuleError, type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ORG1 = "u_org1"; // owns Siargao
const ADMIN = "u_admin";
const anaConfirmed = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
const siargao = (s: DbState) => s.packages.find((p) => p.id === "pk_siargao")!;
const ask = (s: DbState, bookingId: string, travelerId = "u_ana", at = NOW) =>
  requestRefund(s, { bookingId, travelerId, reason: "Change of plans" }, at);
const afterGrace = (balanceDueDate: string) => new Date(endOfDay(balanceDueDate).getTime() + GRACE_MS + 60_000);

describe("one refund per booking", () => {
  it("a refund the traveler asked for is reused by an overdue cancel", () => {
    let s = fresh();
    const ana = anaConfirmed(s);
    s = ask(s, ana.id);
    s = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, afterGrace(ana.balanceDueDate));
    expect(s.refunds.filter((r) => r.bookingId === ana.id)).toHaveLength(1);
  });

  it("an already approved refund is reused by an overdue cancel", () => {
    let s = fresh();
    const ana = anaConfirmed(s);
    s = ask(s, ana.id);
    const rf = s.refunds.find((r) => r.bookingId === ana.id)!;
    s = approveRefund(s, { refundId: rf.id, organizerId: ORG1 }, NOW);
    s = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, afterGrace(ana.balanceDueDate));
    const mine = s.refunds.filter((r) => r.bookingId === ana.id);
    expect(mine).toHaveLength(1);
    expect(mine[0].status).toBe("approved");
  });
});

describe("approveRefund never returns more than was paid", () => {
  it("counts other approved and recorded refunds on the booking", () => {
    let s = fresh();
    const ana = anaConfirmed(s);
    const paid = ana.downPaymentPerSeat * ana.seats;
    s = ask(s, ana.id);
    const rf = s.refunds.find((r) => r.bookingId === ana.id)!;
    s.refunds.push({ id: "rf_old", bookingId: ana.id, amount: 1000, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    expect(() => approveRefund(s, { refundId: rf.id, organizerId: ORG1, amount: paid }, NOW)).toThrow(RuleError);
    const ok = approveRefund(s, { refundId: rf.id, organizerId: ORG1, amount: paid - 1000 }, NOW);
    expect(ok.refunds.find((r) => r.id === rf.id)!.status).toBe("approved");
  });
});

describe("a cancellation the traveler did not choose refunds everything paid", () => {
  const PAID = 10_000;
  /** Ana's confirmed booking with exactly ₱10,000 verified. */
  function paidTenThousand() {
    const s = fresh();
    const ana = anaConfirmed(s);
    const verified = s.payments.filter((p) => p.bookingId === ana.id && p.status === "verified");
    verified.forEach((p, i) => (p.amount = i === 0 ? PAID : 0));
    return { s, ana };
  }
  /** Ana asks for a refund and the organizer approves only ₱5,000 of it, not yet recorded. */
  function withApprovedHalf() {
    const { s: base, ana } = paidTenThousand();
    let s = ask(base, ana.id);
    const rf = s.refunds.find((r) => r.bookingId === ana.id)!;
    s = approveRefund(s, { refundId: rf.id, organizerId: ORG1, amount: 5_000 }, NOW);
    return { s, ana };
  }
  const settled = (s: DbState, bookingId: string) =>
    s.refunds.filter((r) => r.bookingId === bookingId && (r.status === "approved" || r.status === "recorded"));
  const total = (s: DbState, bookingId: string) => settled(s, bookingId).reduce((n, r) => n + r.amount, 0);
  const openOf = (s: DbState, bookingId: string) =>
    s.refunds.filter((r) => r.bookingId === bookingId && (r.status === "requested" || r.status === "approved"));
  const decline = (s: DbState, b: { id: string; travelerId: string }) => {
    const pkg = siargao(s);
    const shift = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    s = rescheduleDeparture(
      s,
      { packageId: pkg.id, organizerId: ORG1, startDate: shift(pkg.content.startDate), endDate: shift(pkg.content.endDate), reason: "Typhoon" },
      NOW,
    );
    return respondToDateChange(s, { bookingId: b.id, travelerId: b.travelerId, accept: false }, NOW);
  };

  it("organizer cancel tops up an approved partial refund to the full ₱10,000", () => {
    const { s: before, ana } = withApprovedHalf();
    const s = cancelDeparture(before, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    expect(total(s, ana.id)).toBe(PAID);
    expect(openOf(s, ana.id)).toHaveLength(1);
  });

  it("declining new dates tops up an approved partial refund to the full ₱10,000", () => {
    const { s: before, ana } = withApprovedHalf();
    const s = decline(before, ana);
    expect(s.bookings.find((b) => b.id === ana.id)!.status).toBe("cancelled");
    expect(total(s, ana.id)).toBe(PAID);
    expect(openOf(s, ana.id)).toHaveLength(1);
  });

  it("organizer cancel approves a requested refund for what is left after recorded refunds", () => {
    const { s: base, ana } = paidTenThousand();
    base.refunds.push({ id: "rf_old", bookingId: ana.id, amount: 3_000, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    const s = cancelDeparture(ask(base, ana.id), { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    const open = openOf(s, ana.id);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "approved", amount: 7_000 });
    expect(total(s, ana.id)).toBe(PAID);
  });

  it("declining new dates approves a requested refund for what is left after recorded refunds", () => {
    const { s: base, ana } = paidTenThousand();
    base.refunds.push({ id: "rf_old", bookingId: ana.id, amount: 3_000, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    // The traveler cannot ask while a date change is open, so the request comes first.
    const s = decline(ask(base, ana.id), ana);
    const open = openOf(s, ana.id);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "approved", amount: 7_000 });
    expect(total(s, ana.id)).toBe(PAID);
  });

  it("closes an open request when everything paid was already recorded as refunded", () => {
    const { s: base, ana } = paidTenThousand();
    const asked = ask(base, ana.id);
    asked.refunds.push({ id: "rf_old", bookingId: ana.id, amount: PAID, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    const s = cancelDeparture(asked, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    expect(openOf(s, ana.id)).toHaveLength(0);
    expect(total(s, ana.id)).toBe(PAID);
  });

  it("a new full refund leaves out what was already recorded", () => {
    const { s: base, ana } = paidTenThousand();
    base.refunds.push({ id: "rf_old", bookingId: ana.id, amount: 3_000, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    const s = cancelDeparture(base, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    expect(openOf(s, ana.id)).toHaveLength(1);
    expect(total(s, ana.id)).toBe(PAID);
  });
});

describe("an overdue cancel never refunds more than is left to refund", () => {
  const PAID = 10_000;
  function paidTenThousand() {
    const s = fresh();
    const ana = anaConfirmed(s);
    const verified = s.payments.filter((p) => p.bookingId === ana.id && p.status === "verified");
    verified.forEach((p, i) => (p.amount = i === 0 ? PAID : 0));
    return { s, ana };
  }
  const recorded = (amount: number, bookingId: string) => ({
    id: "rf_old",
    bookingId,
    amount,
    reason: "Earlier",
    origin: "organizer" as const,
    status: "recorded" as const,
    requestedAt: NOW.toISOString(),
  });
  const cancel = (s: DbState, bookingId: string, due: string) =>
    cancelOverdueBooking(s, { bookingId, organizerId: ORG1, reason: "Unpaid" }, afterGrace(due));

  it("asks for what is left after recorded refunds, still as a request", () => {
    const { s: base, ana } = paidTenThousand();
    base.refunds.push(recorded(3_000, ana.id));
    const s = cancel(base, ana.id, ana.balanceDueDate);
    const open = s.refunds.filter((r) => r.bookingId === ana.id && r.status !== "recorded");
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "requested", amount: 7_000 });
  });

  it("opens no refund when everything paid was already recorded as refunded", () => {
    const { s: base, ana } = paidTenThousand();
    base.refunds.push(recorded(PAID, ana.id));
    const s = cancel(base, ana.id, ana.balanceDueDate);
    expect(s.bookings.find((b) => b.id === ana.id)!.status).toBe("cancelled");
    expect(s.refunds.filter((r) => r.bookingId === ana.id && r.status !== "recorded")).toHaveLength(0);
  });

  it("leaves an open requested refund at its amount, with exactly one open refund", () => {
    const { s: base, ana } = paidTenThousand();
    const s0 = ask(base, ana.id);
    s0.refunds.find((r) => r.bookingId === ana.id)!.amount = 4_000;
    const s = cancel(s0, ana.id, ana.balanceDueDate);
    const open = s.refunds.filter((r) => r.bookingId === ana.id && (r.status === "requested" || r.status === "approved"));
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "requested", amount: 4_000 });
  });

  it("still asks for the full amount paid when nothing was refunded", () => {
    const { s: base, ana } = paidTenThousand();
    const s = cancel(base, ana.id, ana.balanceDueDate);
    const open = s.refunds.filter((r) => r.bookingId === ana.id);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ status: "requested", amount: PAID });
  });
});

describe("approveRefund takes whole pesos only", () => {
  it("refuses a non-integer amount", () => {
    let s = fresh();
    const ana = anaConfirmed(s);
    s = ask(s, ana.id);
    const rf = s.refunds.find((r) => r.bookingId === ana.id)!;
    expect(() => approveRefund(s, { refundId: rf.id, organizerId: ORG1, amount: 1000.5 }, NOW)).toThrow(RuleError);
    expect(approveRefund(s, { refundId: rf.id, organizerId: ORG1, amount: 1000 }, NOW).refunds.find((r) => r.id === rf.id)!.amount).toBe(1000);
  });
});

describe("a report's booking must belong to its package", () => {
  const REASON = "The organizer did not show up at the meeting point.";
  it("refuses a booking from another package", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    expect(ana.packageId).toBe("pk_siargao");
    expect(() => createReport(s, { reporterId: "u_ana", packageId: "pk_elnido", bookingId: ana.id, reason: REASON }, NOW)).toThrow(RuleError);
  });

  it("accepts a booking from the same package", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const n = createReport(s, { reporterId: "u_ana", packageId: "pk_siargao", bookingId: ana.id, reason: REASON }, NOW);
    expect(n.reports[0]).toMatchObject({ packageId: "pk_siargao", bookingId: ana.id });
  });
});

describe("a booking keeps the refund terms it was made under", () => {
  it("still lets an existing booking ask after the package turns non-refundable, but not a new one", () => {
    let s = fresh();
    const ana = anaConfirmed(s);
    expect(ana.refundTerms).toMatchObject({ refundable: true, refundDaysBefore: 14 });
    const pkg = siargao(s);
    pkg.pendingEdit = { ...structuredClone(pkg.content), refundable: false, refundDaysBefore: undefined, refundPolicy: "Non-refundable." };
    s = approvePackage(s, { adminId: ADMIN, packageId: "pk_siargao" }, NOW);
    expect(siargao(s).content.refundable).toBe(false);

    expect(ask(s, ana.id).refunds.some((r) => r.bookingId === ana.id)).toBe(true);

    const r = requestBooking(s, { packageId: "pk_siargao", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    s = r.state;
    expect(s.bookings.find((b) => b.id === r.bookingId)!.refundTerms).toMatchObject({ refundable: false, refundPolicy: "Non-refundable." });
    s = approveBooking(s, { bookingId: r.bookingId, organizerId: ORG1 }, NOW);
    s = submitReceipt(s, { bookingId: r.bookingId, travelerId: "u_ben", method: "gcash", receiptName: "r.jpg", receiptData: null }, NOW);
    const pay = s.payments.find((p) => p.bookingId === r.bookingId)!;
    s = verifyReceipt(s, { paymentId: pay.id, organizerId: ORG1 }, NOW);
    expect(() => ask(s, r.bookingId, "u_ben")).toThrow(/non-refundable/i);
  });

  it("bookingTerms lays the booking's terms over the package, keeping the current start date", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const c = { ...structuredClone(siargao(s).content), startDate: "2027-02-01", refundable: false, refundDaysBefore: undefined, refundPolicy: "New" };
    const t = bookingTerms(ana, c);
    expect(t.startDate).toBe("2027-02-01");
    expect(t.refundable).toBe(true);
    expect(t.refundDaysBefore).toBe(14);
    expect(t.refundPolicy).toBe(ana.refundTerms!.refundPolicy);
    const legacy = { ...ana, refundTerms: undefined };
    expect(bookingTerms(legacy, c)).toEqual(c);
  });
});

describe("refund window must be a whole number of days, 0 or more", () => {
  for (const bad of [-5, 1.5]) {
    it(`refuses ${bad}`, () => {
      const s = fresh();
      const good = structuredClone(siargao(s).content);
      const c = { ...good, refundable: true, refundDaysBefore: bad };
      expect(missingForPublish(c).join()).toMatch(/refund window/i);
      // published
      expect(() => savePackage(s, { packageId: "pk_siargao", organizerId: ORG1, content: c })).toThrow(RuleError);
      // draft
      const draft = structuredClone(s);
      siargao(draft).status = "draft";
      expect(() => savePackage(draft, { packageId: "pk_siargao", organizerId: ORG1, content: c })).toThrow(RuleError);
    });
  }

  it("accepts 0 and no window", () => {
    const c = structuredClone(siargao(fresh()).content);
    expect(missingForPublish({ ...c, refundDaysBefore: 0 })).toEqual([]);
    expect(missingForPublish({ ...c, refundDaysBefore: undefined })).toEqual([]);
  });
});

describe("no refund window closes when the trip starts", () => {
  it("refundEligibility is closed from the start day, with the day before as the deadline", () => {
    const c = { ...structuredClone(siargao(fresh()).content), refundable: true, refundDaysBefore: undefined };
    expect(refundEligibility(c, new Date(startOfDay(c.startDate).getTime() - 1))).toEqual({ kind: "eligible", deadline: null });
    expect(refundEligibility(c, startOfDay(c.startDate))).toEqual({ kind: "closed", deadline: "2026-12-24" });
  });

  it("requestRefund refuses once the trip has started", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    ana.refundTerms = { refundable: true, refundPolicy: "Any time before the trip." };
    siargao(s).content.refundDaysBefore = undefined;
    expect(() => ask(s, ana.id, "u_ana", startOfDay(siargao(s).content.startDate))).toThrow(/closed/i);
  });
});
