import { describe, expect, it } from "vitest";
import { approveBooking, decideLatePayment, recordRefund, requestBooking, submitReceipt, verifyReceipt } from "@/lib/db/actions";
import { manilaDate } from "@/lib/db/rules";
import { createSeed } from "@/lib/db/seed";
import { bookingView } from "@/lib/db/selectors";
import type { DbState, Refund } from "@/lib/db/types";
import { journeyOf, organizerJourneyOf } from "./booking-progress";
import { lateClosedWords, lateReviewWords, refundPageWords } from "./late-review-words";
import { refundStepsOf } from "./refund-steps";
import { openActionPrimary } from "@/components/admin/refund-queue";

const NOW = new Date("2026-12-01T02:00:00Z");
const at = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const day = (n: number) => manilaDate(at(n));
const PKG = "pk_late_ui";

/** Ben's ₱2,000 booking on a trip 60 days away, receipt sent now and checked on day 61 for `got`. */
function lateState(plan: "full" | "down_plus_balance", got: number) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG };
  pkg.content = { ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500, refundable: undefined, refundDaysBefore: undefined, processingFeePercent: undefined };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  const admin = s.users.find((u) => u.role === "admin")!;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
  const r = requestBooking(s, { packageId: PKG, travelerId: ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan }, NOW);
  let st = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  st = submitReceipt(st, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
  const payId = st.payments.at(-1)!.id;
  st = verifyReceipt(st, { paymentId: payId, adminId: admin.id, amountReceived: got }, at(61));
  st.demoOffsetMs = at(61.2).getTime() - Date.now();
  return { s: st, id: r.bookingId, payId, admin: admin.id };
}
const view = (s: DbState, id: string) => bookingView(s, id)!;

describe("the journey while a late payment waits for review", () => {
  it.each([["full", 500], ["down_plus_balance", 500]] as const)("says Lakbay is reviewing, never asks to pay (%s)", (plan, got) => {
    const x = lateState(plan, got);
    const v = view(x.s, x.id);
    const t = journeyOf(v, at(61.2));
    expect(t.now).toMatch(/Lakbay is reviewing a payment/);
    expect(t.now).not.toMatch(/Your turn|Pay the balance/);
    expect(t.waitingOn).toBe("lakbay");
    const o = organizerJourneyOf(v, at(61.2));
    expect(o.waitingOn).toBe("lakbay");
    expect(o.now).toMatch(/Lakbay/);
    expect(o.now).not.toMatch(/to pay|balance/i);
  });
});

describe("a closed booking's journey after Lakbay recorded its refund", () => {
  it("names Lakbay, not the organizer, as the one who recorded it", () => {
    const x = lateState("full", 500);
    let s = decideLatePayment(x.s, { paymentId: x.payId, adminId: x.admin, decision: "refund_per_policy", note: "Our delay" }, at(61.3));
    s = recordRefund(s, { refundId: s.refunds.find((r) => r.bookingId === x.id)!.id, actorId: x.admin, reference: "G1" }, at(61.4));
    const t = journeyOf(view(s, x.id), at(61.5));
    expect(t.now).toMatch(/Lakbay recorded/);
  });
});

describe("the decision note on a closed no-refund booking", () => {
  it("is left out of the journey line and the refund outcome (shown elsewhere on the page)", () => {
    const x = lateState("full", 500);
    const s = decideLatePayment(x.s, { paymentId: x.payId, adminId: x.admin, decision: "no_refund", note: "UniqueNote" }, at(61.3));
    const v = view(s, x.id);
    expect(journeyOf(v, at(61.4)).now).not.toContain("UniqueNote");
    expect(lateClosedWords(v.payments, v.refunds, v.paid, false)).not.toContain("UniqueNote");
    expect(lateClosedWords(v.payments, v.refunds, v.paid)).toContain("UniqueNote");
  });
});

describe("the traveler's waiting words", () => {
  it("say a short booking closes on the decision, and a confirmed one stays", () => {
    const short = lateState("full", 500);
    const w = lateReviewWords(view(short.s, short.id).payments, true)!;
    expect(w.text).toMatch(/close/i);
    expect(w.text).not.toMatch(/stays as it is/i);
    const conf = lateState("down_plus_balance", 500);
    expect(lateReviewWords(view(conf.s, conf.id).payments, false)!.text).toMatch(/stays as it is/i);
  });
});

describe("refund steps and words by origin", () => {
  const rf = (o: Partial<Refund>) => ({ id: "r", bookingId: "b", amount: 450, reason: "Payment verified after departure", origin: "admin", status: "approved", requestedAt: "x", ...o }) as Refund;
  it("an admin refund is decided by Lakbay, then Lakbay sends it: never requested nor organizer-approved", () => {
    const steps = refundStepsOf(rf({}));
    expect(steps.map((s) => s.label)).toEqual(["Decided by Lakbay after a payment review", "Money sent"]);
    expect(steps.map((s) => s.state)).toEqual(["done", "current"]);
    expect(refundStepsOf(rf({ status: "recorded" })).map((s) => s.state)).toEqual(["done", "done"]);
  });
  it("other refunds keep the four steps", () => {
    expect(refundStepsOf(rf({ origin: "traveler", status: "organizer_approved" })).map((s) => [s.label, s.state])).toEqual([
      ["Requested", "done"], ["Organizer approved", "done"], ["Lakbay approved", "current"], ["Money sent", "todo"],
    ]);
  });
  it("the refund page words an admin refund as Lakbay's decision", () => {
    const w = refundPageWords(rf({ decisionNote: "Our delay" }));
    expect(w.title).not.toMatch(/request/i);
    expect(w.amountLabel).not.toMatch(/requested/i);
    expect(w.line).toMatch(/Decided by Lakbay after a payment review/);
    expect(w.line).toContain("Our delay");
    expect(w.line).not.toMatch(/Your reason/);
    const t = refundPageWords(rf({ origin: "traveler", reason: "Sick" }));
    expect(t.title).toBe("Refund request");
    expect(t.line).toMatch(/Your reason: Sick/);
  });
});

describe("the one orange button on /admin/refunds", () => {
  it("is never on an Open card while a late payment waits", () => {
    expect([0, 1, 2].map((i) => openActionPrimary(i, 1))).toEqual([false, false, false]);
  });
  it("is only on the first Open card otherwise", () => {
    expect([0, 1, 2].map((i) => openActionPrimary(i, 0))).toEqual([true, false, false]);
  });
});
