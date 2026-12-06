import { describe, expect, it } from "vitest";
import {
  approveBooking,
  approvePackage,
  cancelDeparture,
  createReport,
  declineBooking,
  reconcile,
  rejectRefund,
  replyToReport,
  resolveReport,
  requestBooking,
  requestRefund,
  savePackage,
  submitPackageForReview,
  submitReceipt,
  verifyReceipt,
} from "./actions";
import { bookingBalance, HOLD_MS, endOfDay, missingForPublish } from "./rules";
import { createSeed } from "./seed";
import { notificationsFor } from "./phase5-selectors";
import { disputesAwaitingReply, organizerDisputes, reportsForAdmin } from "./phase5-selectors";
import { bookingView } from "./selectors";
import { RuleError, type DbState } from "./types";

// Regression tests for the Phase 6 requirements audit (gaps found by an independent review).
const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ORG1 = "u_org1";
const ORG2 = "u_org2";
const anaConfirmed = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
const receipt = (s: DbState, bookingId: string, travelerId: string, at = NOW) =>
  submitReceipt(s, { bookingId, travelerId, method: "gcash", referenceNumber: "REF1", receiptName: "r.jpg", receiptData: null }, at);

describe("a package under review must stay complete", () => {
  it("refuses an incomplete save while pending_review", () => {
    const s = fresh();
    const c = structuredClone(s.packages.find((p) => p.id === "pk_bohol_review")!.content);
    expect(() => savePackage(s, { packageId: "pk_bohol_review", organizerId: ORG1, content: { ...c, refundPolicy: "" } })).toThrow(/refund policy/i);
    expect(() => savePackage(s, { packageId: "pk_bohol_review", organizerId: ORG1, content: { ...c, pricePerSeat: 0 } })).toThrow(/price/i);
  });

  it("the admin cannot approve an incomplete package or edit", () => {
    const s = fresh();
    s.packages.find((p) => p.id === "pk_bohol_review")!.content.refundPolicy = "";
    expect(() => approvePackage(s, { adminId: "u_admin", packageId: "pk_bohol_review" }, NOW)).toThrow(/incomplete/i);
  });
});

describe("hold deadlines are enforced at the moment of the action", () => {
  it("an organizer cannot approve or decline a request whose 24h lapsed", () => {
    const s = fresh();
    const r = requestBooking(s, { packageId: "pk_pulag", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    const late = new Date(NOW.getTime() + HOLD_MS + 10_000);
    expect(() => approveBooking(r.state, { bookingId: r.bookingId, organizerId: ORG2 }, late)).toThrow(/expired/i);
    expect(() => declineBooking(r.state, { bookingId: r.bookingId, organizerId: ORG2, reason: "no" }, late)).toThrow(/expired/i);
  });

  it("a traveler cannot upload a receipt after the 24h after approval", () => {
    const s = fresh();
    const r = requestBooking(s, { packageId: "pk_pulag", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    const approved = approveBooking(r.state, { bookingId: r.bookingId, organizerId: ORG2 }, NOW);
    const late = new Date(NOW.getTime() + HOLD_MS + 10_000);
    expect(() => receipt(approved, r.bookingId, "u_ben", late)).toThrow(/expired/i);
  });
});

describe("slots cannot be oversold by approving an edit", () => {
  it("re-checks total slots against bookings made while the edit waited", () => {
    const s = fresh();
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    pkg.pendingEdit = { ...structuredClone(pkg.content), totalSlots: 3, pricePerSeat: 12000 }; // 5 seats are already held
    expect(() => approvePackage(s, { adminId: "u_admin", packageId: "pk_siargao" }, NOW)).toThrow(/slots are now booked/i);
  });
});

describe("refunds and receipts cannot conflict", () => {
  it("blocks a refund request while a receipt is being checked", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const withReceipt = receipt(s, ana.id, "u_ana"); // the balance receipt
    expect(() => requestRefund(withReceipt, { bookingId: ana.id, travelerId: "u_ana", reason: "Changed plans" }, NOW)).toThrow(/still being checked/i);
  });

  it("blocks new payments while a refund is open, and shows nothing payable", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const open = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Changed plans" }, NOW);
    expect(() => receipt(open, ana.id, "u_ana")).toThrow(/refund is open/i);
    expect(bookingView(open, ana.id)!.nextRequired).toBeNull();
  });

  it("cannot verify a receipt on a booking that is no longer active", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const withReceipt = receipt(s, ana.id, "u_ana");
    const pay = withReceipt.payments.find((p) => p.bookingId === ana.id && p.status === "submitted")!;
    withReceipt.bookings.find((b) => b.id === ana.id)!.status = "cancelled";
    expect(() => verifyReceipt(withReceipt, { paymentId: pay.id, adminId: "u_admin", amountReceived: withReceipt.payments.find((q) => q.id === pay.id)!.amount }, NOW)).toThrow(/no longer active/i);
  });

  it("cancelling a departure answers an open refund instead of opening a second one", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const asked = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Changed plans" }, NOW);
    const n = cancelDeparture(asked, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    const rfs = n.refunds.filter((r) => r.bookingId === ana.id);
    expect(rfs.length).toBe(1);
    expect(rfs[0].status).toBe("organizer_approved");
  });
});

describe("the data layer validates package dates and integers", () => {
  const base = () => structuredClone(fresh().packages.find((p) => p.id === "pk_siargao")!.content);

  it("rejects an end date before the start date", () => {
    expect(missingForPublish({ ...base(), endDate: "2026-12-01", startDate: "2026-12-10" })).toContain("an end date on or after the start date");
  });
  it("rejects fractional price, down payment and slots", () => {
    expect(missingForPublish({ ...base(), pricePerSeat: 99.5 }).join()).toMatch(/price/);
    expect(missingForPublish({ ...base(), downPaymentPerSeat: 10.5 }).join()).toMatch(/down payment/);
    expect(missingForPublish({ ...base(), totalSlots: 2.5 }).join()).toMatch(/total slots/);
  });
  it("requires a future start date when a new package is submitted", () => {
    const s = fresh();
    const pk = s.packages.find((p) => p.id === "pk_bohol_review")!;
    pk.status = "draft";
    pk.content.startDate = "2026-11-01";
    pk.content.endDate = "2026-11-03";
    pk.content.balanceDueDate = "2026-10-25";
    expect(() => submitPackageForReview(s, { packageId: "pk_bohol_review", organizerId: ORG1 }, NOW)).toThrow(/future/i);
  });
});

describe("requests", () => {
  it("only travelers can request a seat", () => {
    const s = fresh();
    expect(() => requestBooking(s, { packageId: "pk_pulag", travelerId: ORG1, travelerNames: ["Marco V"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW)).toThrow(/only travelers/i);
    expect(() => requestBooking(s, { packageId: "pk_pulag", travelerId: "nobody", travelerNames: ["No Body"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW)).toThrow(/only travelers/i);
  });

  it("refuses a request made at a price the traveler did not see", () => {
    const s = fresh();
    const pkg = s.packages.find((p) => p.id === "pk_pulag")!;
    pkg.content.pricePerSeat = 4000; // an approved edit landed while the form was open
    const input = { packageId: "pk_pulag", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" as const };
    expect(() => requestBooking(s, { ...input, expectedPricePerSeat: 3300, expectedDownPaymentPerSeat: 1000 }, NOW)).toThrow(/price changed/i);
    const ok = requestBooking(s, { ...input, expectedPricePerSeat: 4000, expectedDownPaymentPerSeat: 1000 }, NOW);
    expect(ok.state.bookings.find((b) => b.id === ok.bookingId)!.pricePerSeat).toBe(4000);
  });
});

describe("a booking with an open refund does not complete", () => {
  it("stays confirmed while the refund is open, completes after it is rejected", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const pkg = s.packages.find((p) => p.id === ana.packageId)!;
    // Only a fully paid booking completes: pay the rest first.
    s.payments.push({ ...s.payments.find((p) => p.bookingId === ana.id && p.status === "verified")!, id: "pay_rest", amount: bookingBalance(ana) });
    const after = new Date(endOfDay(pkg.content.endDate).getTime() + 60_000);
    const asked = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Changed plans" }, NOW);
    expect(reconcile(asked, after).bookings.find((b) => b.id === ana.id)!.status).toBe("confirmed");
    const rf = asked.refunds.find((r) => r.bookingId === ana.id)!;
    const rejected = rejectRefund(asked, { refundId: rf.id, actorId: ORG1, reason: "Past the free window" }, NOW);
    expect(reconcile(rejected, after).bookings.find((b) => b.id === ana.id)!.status).toBe("completed");
  });
});

describe("expectation of RuleError type", () => {
  it("rule failures are RuleError", () => {
    const s = fresh();
    try {
      requestBooking(s, { packageId: "pk_moalboal", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(RuleError);
    }
  });
});

describe("booking disputes: organizer replies once, admin sees both sides", () => {
  const REASON = "The pickup was two hours late and nobody answered.";
  const filed = () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const n = createReport(s, { reporterId: "u_ana", bookingId: ana.id, reason: REASON }, NOW);
    return { s: n, ana, id: n.reports[0].id };
  };

  it("notifies the organizer when a traveler files a dispute about their booking", () => {
    const { s } = filed();
    const n = notificationsFor(s, ORG1)[0];
    expect(n.title).toMatch(/dispute/i);
    expect(n.href).toBe("/organizer/disputes");
    expect(organizerDisputes(s, ORG1).length).toBe(1);
    expect(organizerDisputes(s, ORG2).length).toBe(0);
  });

  it("counts disputes awaiting a reply: drops after a reply or a resolution", () => {
    const { s, id } = filed();
    expect(disputesAwaitingReply(s, ORG1)).toBe(1);
    expect(disputesAwaitingReply(s, ORG2)).toBe(0);
    const r = replyToReport(s, { reportId: id, organizerId: ORG1, text: "We messaged the group at 5am about the delay." }, NOW);
    expect(disputesAwaitingReply(r, ORG1)).toBe(0);
    const done = resolveReport(s, { adminId: "u_admin", reportId: id, resolution: "Refund agreed." }, NOW);
    expect(disputesAwaitingReply(done, ORG1)).toBe(0);
  });

  it("does not notify an organizer about a listing report", () => {
    const s = createReport(fresh(), { reporterId: "u_ana", packageId: "pk_siargao", reason: REASON }, NOW);
    expect(notificationsFor(s, ORG1).some((x) => /dispute/i.test(x.title))).toBe(false);
    expect(organizerDisputes(s, ORG1).length).toBe(0);
  });

  it("lets the organizer reply once, and the admin sees the reply", () => {
    const { s, id } = filed();
    const r = replyToReport(s, { reportId: id, organizerId: ORG1, text: "We messaged the group at 5am about the delay." }, NOW);
    expect(reportsForAdmin(r).open[0].report.organizerReply).toMatch(/5am/);
    expect(notificationsFor(r, "u_admin")[0].title).toMatch(/replied/i);
    expect(() => replyToReport(r, { reportId: id, organizerId: ORG1, text: "Another answer to add." }, NOW)).toThrow(/already replied/i);
  });

  it("refuses replies from the wrong person, too short, or after resolution", () => {
    const { s, id } = filed();
    expect(() => replyToReport(s, { reportId: id, organizerId: ORG2, text: "Not my booking at all." }, NOW)).toThrow(/your own booking/i);
    expect(() => replyToReport(s, { reportId: id, organizerId: "u_ana", text: "I am the traveler." }, NOW)).toThrow(/your own booking/i);
    expect(() => replyToReport(s, { reportId: id, organizerId: ORG1, text: "no" }, NOW)).toThrow(/sentence/i);
    const done = resolveReport(s, { adminId: "u_admin", reportId: id, resolution: "Refund agreed." }, NOW);
    expect(() => replyToReport(done, { reportId: id, organizerId: ORG1, text: "Too late to answer." }, NOW)).toThrow(/already resolved/i);
  });

  it("the admin can resolve without a reply, and both sides are notified", () => {
    const { s, id } = filed();
    const done = resolveReport(s, { adminId: "u_admin", reportId: id, resolution: "Organizer will refund the pickup fee." }, NOW);
    expect(notificationsFor(done, "u_ana")[0].title).toBe("Your report was resolved");
    expect(notificationsFor(done, ORG1)[0].title).toMatch(/dispute about your booking was resolved/i);
  });

  it("an organizer-filed report tells the traveler only the outcome", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const n = createReport(s, { reporterId: ORG1, bookingId: ana.id, reason: "The traveler sent a fake receipt twice." }, NOW);
    expect(notificationsFor(n, "u_ana").some((x) => /dispute/i.test(x.title))).toBe(false);
    expect(organizerDisputes(n, ORG1).length).toBe(0);
    const done = resolveReport(n, { adminId: "u_admin", reportId: n.reports[0].id, resolution: "Receipt was fine." }, NOW);
    expect(notificationsFor(done, "u_ana")[0].title).toMatch(/was resolved/i);
  });
});
