import { describe, expect, it } from "vitest";
import {
  approveBooking,
  approvePackage,
  approveRefund,
  cancelOverdueBooking,
  requestBooking,
  requestRefund,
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
