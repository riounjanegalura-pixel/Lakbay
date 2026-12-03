import { describe, expect, it } from "vitest";
import {
  approveRefund,
  cancelBooking,
  cancelDeparture,
  cancelOverdueBooking,
  createPackageDraft,
  duplicatePackage,
  postAnnouncement,
  recordRefund,
  rejectRefund,
  requestRefund,
  savePackage,
  submitPackageForReview,
  submitVerificationDocs,
} from "./actions";
import { bookingView } from "./selectors";
import { organizerOverview, organizerRefunds, organizerRequests } from "./organizer-selectors";
import { GRACE_MS, endOfDay, slotsLeft } from "./rules";
import { createSeed } from "./seed";
import { RuleError, type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ORG1 = "u_org1"; // verified, owns Siargao, El Nido, Moalboal, Coron, Bohol (in review)
const siargao = (s: DbState) => s.packages.find((p) => p.id === "pk_siargao")!;
const anaConfirmed = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;

describe("refunds", () => {
  function requested() {
    const s = fresh();
    const ana = anaConfirmed(s);
    const next = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Change of plans" }, NOW);
    return { s: next, ana, refund: next.refunds.find((r) => r.bookingId === ana.id)! };
  }

  it("approve → record cancels the booking, frees the slots and marks it refunded", () => {
    const { s, ana, refund } = requested();
    const before = slotsLeft(siargao(s), s.bookings);
    let n = approveRefund(s, { refundId: refund.id, organizerId: ORG1 }, NOW);
    expect(n.refunds[0].status).toBe("approved");
    expect(n.bookings.find((b) => b.id === ana.id)!.status).toBe("confirmed"); // still held until recorded
    n = recordRefund(n, { refundId: refund.id, organizerId: ORG1 }, NOW);
    const b = n.bookings.find((x) => x.id === ana.id)!;
    expect(b.status).toBe("cancelled");
    expect(b.paymentStatus).toBe("refunded");
    expect(slotsLeft(siargao(n), n.bookings)).toBe(before + ana.seats);
  });

  it("can approve a partial amount per the refund policy, never more than was paid", () => {
    const { s, refund } = requested();
    const n = approveRefund(s, { refundId: refund.id, organizerId: ORG1, amount: 3000 }, NOW);
    expect(n.refunds.find((r) => r.id === refund.id)!.amount).toBe(3000);
    expect(() => approveRefund(s, { refundId: refund.id, organizerId: ORG1, amount: 999999 }, NOW)).toThrow(RuleError);
  });

  it("reject needs a reason, keeps the booking confirmed and the traveler's payment partially paid", () => {
    const { s, ana, refund } = requested();
    expect(() => rejectRefund(s, { refundId: refund.id, organizerId: ORG1, reason: " " }, NOW)).toThrow();
    const n = rejectRefund(s, { refundId: refund.id, organizerId: ORG1, reason: "Past the free-cancellation window" }, NOW);
    const b = n.bookings.find((x) => x.id === ana.id)!;
    expect(n.refunds.find((r) => r.id === refund.id)!.status).toBe("rejected");
    expect(b.status).toBe("confirmed");
    expect(b.paymentStatus).toBe("partially_paid");
  });

  it("only the trip's organizer can answer, and not twice, and record only after approval", () => {
    const { s, refund } = requested();
    expect(() => approveRefund(s, { refundId: refund.id, organizerId: "u_org2" }, NOW)).toThrow(/organizer/i);
    expect(() => recordRefund(s, { refundId: refund.id, organizerId: ORG1 }, NOW)).toThrow(/approve/i);
    const n = approveRefund(s, { refundId: refund.id, organizerId: ORG1 }, NOW);
    expect(() => rejectRefund(n, { refundId: refund.id, organizerId: ORG1, reason: "no" }, NOW)).toThrow(/already/i);
  });

  it("each queue row carries what is left to refund: paid less other approved and recorded refunds", () => {
    const { s, ana, refund } = requested();
    const paid = bookingView(s, ana.id)!.paid;
    expect(organizerRefunds(s, ORG1).open.find((r) => r.refund.id === refund.id)!.left).toBe(paid);
    s.refunds.push({ id: "rf_old", bookingId: ana.id, amount: 1000, reason: "Earlier", origin: "organizer", status: "recorded", requestedAt: NOW.toISOString() });
    s.refunds.push({ id: "rf_rej", bookingId: ana.id, amount: 500, reason: "Earlier", origin: "traveler", status: "rejected", requestedAt: NOW.toISOString() });
    const row = organizerRefunds(s, ORG1).open.find((r) => r.refund.id === refund.id)!;
    expect(row.paid).toBe(paid);
    expect(row.left).toBe(paid - 1000);
    // The cap the row shows is the one approveRefund enforces.
    expect(() => approveRefund(s, { refundId: refund.id, organizerId: ORG1, amount: row.left + 1 }, NOW)).toThrow(RuleError);
    expect(approveRefund(s, { refundId: refund.id, organizerId: ORG1, amount: row.left }, NOW).refunds.find((r) => r.id === refund.id)!.amount).toBe(row.left);
  });

  it("shows open and closed refunds in the organizer queue", () => {
    const { s, refund } = requested();
    expect(organizerRefunds(s, ORG1).open.map((r) => r.refund.id)).toContain(refund.id);
    const n = rejectRefund(s, { refundId: refund.id, organizerId: ORG1, reason: "No" }, NOW);
    expect(organizerRefunds(n, ORG1).closed.map((r) => r.refund.id)).toContain(refund.id);
  });
});

describe("cancel a departure", () => {
  it("cancels every active booking, notifies, and creates refund records only for paid ones", () => {
    const s = fresh();
    const n = cancelDeparture(s, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon warning" }, NOW);
    expect(siargao(n).status).toBe("cancelled");
    const bookings = n.bookings.filter((b) => b.packageId === "pk_siargao");
    expect(bookings.every((b) => b.status === "cancelled")).toBe(true);
    const refunds = n.refunds.filter((r) => bookings.some((b) => b.id === r.bookingId));
    expect(refunds.length).toBe(2); // Ana (down paid) and Cara (paid in full)
    expect(refunds.every((r) => r.status === "approved")).toBe(true);
    const ana = anaConfirmed(s);
    expect(refunds.find((r) => r.bookingId === ana.id)!.amount).toBe(ana.downPaymentPerSeat * ana.seats);
    expect(n.notifications.filter((x) => x.title === "Departure cancelled").length).toBe(2);
  });

  it("needs a reason, a published trip, and the owner", () => {
    const s = fresh();
    expect(() => cancelDeparture(s, { packageId: "pk_siargao", organizerId: ORG1, reason: "" }, NOW)).toThrow();
    expect(() => cancelDeparture(s, { packageId: "pk_siargao", organizerId: "u_org2", reason: "x" }, NOW)).toThrow(/organizer/i);
    expect(() => cancelDeparture(s, { packageId: "pk_bohol_review", organizerId: ORG1, reason: "x" }, NOW)).toThrow(/published/i);
  });

  it("rejects a receipt that was waiting for review when the departure is cancelled", () => {
    const s = fresh();
    const rejectedOne = s.bookings.find((b) => b.packageId === "pk_batanes" && b.travelerId === "u_ana")!;
    const n = cancelDeparture(s, { packageId: "pk_batanes", organizerId: "u_org2", reason: "Flight cancelled" }, NOW);
    expect(n.bookings.find((b) => b.id === rejectedOne.id)!.status).toBe("cancelled");
  });
});

describe("overdue balance", () => {
  it("lets the organizer cancel only after the grace, and money paid goes through the refund steps", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const due = endOfDay(ana.balanceDueDate).getTime();
    const duringGrace = new Date(due + GRACE_MS - 60_000);
    const afterGrace = new Date(due + GRACE_MS + 60_000);
    expect(() => cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, duringGrace)).toThrow(/grace/i);
    const n = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, afterGrace);
    expect(n.bookings.find((b) => b.id === ana.id)!.status).toBe("cancelled");
    const rf = n.refunds.find((r) => r.bookingId === ana.id)!;
    expect(rf.status).toBe("requested");
    expect(rf.amount).toBe(ana.downPaymentPerSeat * ana.seats);
  });
});

describe("packages", () => {
  it("unverified organizers can draft but not submit", () => {
    const s = fresh();
    const r = createPackageDraft(s, { organizerId: "u_org3" }, NOW);
    expect(r.state.packages.find((p) => p.id === r.packageId)!.status).toBe("draft");
    expect(() => submitPackageForReview(s, { packageId: "pk_draft", organizerId: "u_org3" }, NOW)).toThrow(/verification/i);
  });

  it("lists what is missing before a verified organizer can submit", () => {
    const s = fresh();
    const d = duplicatePackage(s, { packageId: "pk_siargao", organizerId: ORG1 }, NOW);
    const id = d.packageId;
    expect(() => submitPackageForReview(d.state, { packageId: id, organizerId: ORG1 }, NOW)).toThrow(/dates/i);
    const withDates = structuredClone(d.state.packages.find((p) => p.id === id)!.content);
    withDates.startDate = "2027-03-10";
    withDates.endDate = "2027-03-13";
    withDates.balanceDueDate = "2027-03-01";
    const saved = savePackage(d.state, { packageId: id, organizerId: ORG1, content: withDates });
    const submitted = submitPackageForReview(saved, { packageId: id, organizerId: ORG1 }, NOW);
    expect(submitted.packages.find((p) => p.id === id)!.status).toBe("pending_review");
    expect(submitted.notifications.some((n) => n.userId === "u_admin" && n.title === "Listing to review")).toBe(true);
  });

  it("a published package: price/dates/inclusions/refund edits wait for admin, others go live at once", () => {
    const s = fresh();
    const c = structuredClone(siargao(s).content);
    const live = savePackage(s, { packageId: "pk_siargao", organizerId: ORG1, content: { ...c, meetingPoint: "Sayak Airport, Gate 2, 9:00 AM" } });
    expect(siargao(live).content.meetingPoint).toBe("Sayak Airport, Gate 2, 9:00 AM");
    expect(siargao(live).pendingEdit).toBeNull();

    const priced = savePackage(s, { packageId: "pk_siargao", organizerId: ORG1, content: { ...c, pricePerSeat: 11000 } });
    expect(siargao(priced).content.pricePerSeat).toBe(9800); // public version unchanged
    expect(siargao(priced).pendingEdit!.pricePerSeat).toBe(11000);
    expect(() => savePackage(priced, { packageId: "pk_siargao", organizerId: ORG1, content: { ...c, meetingPoint: "x" } })).toThrow(/waiting/i);
    // existing bookings keep their price
    expect(anaConfirmed(priced).pricePerSeat).toBe(9800);
  });

  it("cannot shrink total slots below what is already booked", () => {
    const s = fresh();
    const c = structuredClone(siargao(s).content);
    expect(() => savePackage(s, { packageId: "pk_siargao", organizerId: ORG1, content: { ...c, totalSlots: 3 } })).toThrow(/already booked/i);
  });

  it("only the owner can edit", () => {
    const s = fresh();
    expect(() => savePackage(s, { packageId: "pk_siargao", organizerId: "u_org2", content: siargao(s).content })).toThrow(/organizer/i);
  });
});

describe("announcements and settings", () => {
  it("notifies confirmed joiners of that departure only", () => {
    const s = fresh();
    const n = postAnnouncement(s, { packageId: "pk_siargao", organizerId: ORG1, title: "Pack light", text: "Bring reef-safe sunscreen." }, NOW);
    expect(n.announcements[0].title).toBe("Pack light");
    expect(n.notifications.filter((x) => x.title === "Pack light").length).toBe(2); // Ana and Cara
    expect(() => postAnnouncement(s, { packageId: "pk_siargao", organizerId: ORG1, title: "", text: "x" }, NOW)).toThrow();
  });

  it("document upload moves an organizer to pending verification", () => {
    const s = fresh();
    expect(() => submitVerificationDocs(s, { organizerId: "u_org3", idDocName: "id.jpg", permitDocName: "" }, NOW)).toThrow();
    const n = submitVerificationDocs(s, { organizerId: "u_org3", idDocName: "id.jpg", permitDocName: "permit.pdf" }, NOW);
    expect(n.organizers.find((o) => o.userId === "u_org3")!.verification).toBe("pending");
  });
});

describe("organizer views", () => {
  it("counts the queues", () => {
    const s = fresh();
    const ov = organizerOverview(s, "u_org2")!;
    expect(ov.counts.requests).toBe(organizerRequests(s, "u_org2").length);
    expect(ov.counts.requests).toBeGreaterThan(0); // Ana's pending Sagada request
  });
});

describe("cancelKind and refund origin (never parsed from text)", () => {
  it("traveler cancel", () => {
    const s = fresh();
    const pending = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "pending")!;
    const n = cancelBooking(s, { bookingId: pending.id, travelerId: "u_ana", reason: "Plans changed" }, NOW);
    const b = n.bookings.find((x) => x.id === pending.id)!;
    expect(b.cancelKind).toBe("traveler");
    expect(b.reason).toBe("Plans changed");
  });

  it("departure cancel stores the plain reason and kind, and refunds are organizer-opened", () => {
    const n = cancelDeparture(fresh(), { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon warning" }, NOW);
    const bs = n.bookings.filter((b) => b.packageId === "pk_siargao");
    expect(bs.every((b) => b.cancelKind === "departure" && b.reason === "Typhoon warning")).toBe(true);
    expect(n.refunds.every((r) => r.origin === "organizer")).toBe(true);
  });

  it("overdue cancel", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const after = new Date(endOfDay(ana.balanceDueDate).getTime() + GRACE_MS + 60_000);
    const n = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, after);
    const b = n.bookings.find((x) => x.id === ana.id)!;
    expect(b.cancelKind).toBe("overdue");
    expect(b.reason).toBe("Unpaid");
    expect(n.refunds.find((r) => r.bookingId === ana.id)!.origin).toBe("organizer");
  });

  it("traveler refund request then record", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    let n = requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Change of plans" }, NOW);
    const rf = n.refunds.find((r) => r.bookingId === ana.id)!;
    expect(rf.origin).toBe("traveler");
    n = approveRefund(n, { refundId: rf.id, organizerId: ORG1 }, NOW);
    n = recordRefund(n, { refundId: rf.id, organizerId: ORG1 }, NOW);
    expect(n.bookings.find((b) => b.id === ana.id)!.cancelKind).toBe("refund");
  });
});

describe("approved-refund display state", () => {
  it("stored payment status stays refund_requested; the view reports the open refund as approved", () => {
    const n = cancelDeparture(fresh(), { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    const ana = n.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === "pk_siargao")!;
    expect(ana.paymentStatus).toBe("refund_requested"); // stored status unchanged
    expect(bookingView(n, ana.id)!.openRefund).toBe("approved");
  });

  it("is null when no refund is open", () => {
    const s = fresh();
    expect(bookingView(s, anaConfirmed(s).id)!.openRefund).toBeNull();
  });
});
