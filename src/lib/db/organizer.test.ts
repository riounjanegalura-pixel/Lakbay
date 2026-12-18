import { describe, expect, it } from "vitest";
import {
  approvePackage,
  cancelBooking,
  cancelForCredit,
  cancelDeparture,
  cancelOverdueBooking,
  createPackageDraft,
  duplicatePackage,
  postAnnouncement,
  recordRefund,
  setRefundGcash,
  savePackage,
  submitPackageForReview,
  submitVerificationDocs,
} from "./actions";
import { bookingView } from "./selectors";
import { organizerOverview, organizerRefunds, organizerRequests } from "./organizer-selectors";
import { GRACE_MS, endOfDay, slotsLeft } from "./rules";
import { createSeed } from "./seed";
import { type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ORG1 = "u_org1"; // verified, owns Siargao, El Nido, Moalboal, Coron, Bohol (in review)
const siargao = (s: DbState) => s.packages.find((p) => p.id === "pk_siargao")!;
const anaConfirmed = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;

describe("listing deadlines in Manila", () => {
  it("blocks past due dates and rechecks a pending listing at approval", () => {
    const s = fresh();
    const pkg = siargao(s);
    pkg.status = "draft";
    const input = { packageId: pkg.id, organizerId: ORG1 };
    pkg.content.balanceDueDate = "2026-11-30";
    expect(() => savePackage(s, { ...input, content: pkg.content }, NOW)).toThrow(/past/);
    expect(() => submitPackageForReview(s, input, NOW)).toThrow(/balance due date/);
    Object.assign(pkg.content, { startDate: "2026-12-27", endDate: "2026-12-28", balanceDueDate: "2026-12-27" });
    expect(() => submitPackageForReview(s, input, NOW)).toThrow(/balance due date/);
    pkg.content.balanceDueDate = "2026-12-26";
    expect(() => submitPackageForReview(s, input, new Date("2026-12-19T02:00:00Z"))).not.toThrow();
    pkg.content.balanceDueDate = "2026-12-01";
    const pending = submitPackageForReview(s, input, NOW);
    const review = { adminId: "u_admin", packageId: pkg.id };
    expect(siargao(approvePackage(pending, review, NOW)).status).toBe("published");
    expect(() => approvePackage(pending, review, new Date("2026-12-01T16:00:00Z"))).toThrow(/balance due date/);
  });
});

describe("refunds", () => {
  /** The organizer cancels Siargao: Ana's money is owed back, with no approval step. */
  function owed() {
    const s = fresh();
    const ana = anaConfirmed(s);
    const next = cancelDeparture(s, { packageId: "pk_siargao", organizerId: ORG1, reason: "Typhoon" }, NOW);
    return { s: next, ana, refund: next.refunds.find((r) => r.bookingId === ana.id)! };
  }

  it("a traveler's own cancellation becomes Lakbay credit, frees the slots and opens no refund", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const before = slotsLeft(siargao(s), s.bookings, s.payments);
    const n = cancelForCredit(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Change of plans" }, NOW);
    expect(n.bookings.find((b) => b.id === ana.id)!.status).toBe("cancelled");
    expect(n.refunds.some((r) => r.bookingId === ana.id)).toBe(false);
    expect(n.credits.at(-1)!.total).toBe(Math.round(bookingView(s, ana.id)!.paid * 0.9));
    expect(slotsLeft(siargao(n), n.bookings, n.payments)).toBe(before + ana.seats);
  });

  it("record needs Lakbay, a GCash number and a reference, then marks it refunded", () => {
    const { s, ana, refund } = owed();
    expect(() => recordRefund(s, { refundId: refund.id, actorId: ORG1, reference: "x" }, NOW)).toThrow();
    const withNumber = ana.refundGcash ? s : setRefundGcash(s, { bookingId: ana.id, travelerId: "u_ana", gcash: "09171234567" }, NOW);
    const n = recordRefund(withNumber, { refundId: refund.id, actorId: "u_admin", reference: "GC-1" }, NOW);
    expect(n.bookings.find((x) => x.id === ana.id)!.paymentStatus).toBe("refunded");
    expect(() => recordRefund(n, { refundId: refund.id, actorId: "u_admin", reference: "GC-2" }, NOW)).toThrow(/already sent/);
  });

  it("shows open and closed refunds in the organizer queue", () => {
    const { s, ana, refund } = owed();
    expect(organizerRefunds(s, ORG1).open.map((r) => r.refund.id)).toContain(refund.id);
    const withNumber = ana.refundGcash ? s : setRefundGcash(s, { bookingId: ana.id, travelerId: "u_ana", gcash: "09171234567" }, NOW);
    const n = recordRefund(withNumber, { refundId: refund.id, actorId: "u_admin", reference: "GC-1" }, NOW);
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
  it("lets the organizer cancel only after the grace, and the down payment is kept", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const due = endOfDay(ana.balanceDueDate).getTime();
    const duringGrace = new Date(due + GRACE_MS - 60_000);
    const afterGrace = new Date(due + GRACE_MS + 60_000);
    expect(() => cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, duringGrace)).toThrow(/grace/i);
    const n = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: ORG1, reason: "Unpaid" }, afterGrace);
    expect(n.bookings.find((b) => b.id === ana.id)!.status).toBe("cancelled");
    expect(n.refunds.some((r) => r.bookingId === ana.id)).toBe(false);
    expect(n.bookings.find((b) => b.id === ana.id)!.seatsKept).toBeUndefined();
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
    withDates.balanceDueDate = "2027-02-01";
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
    // Bookings need no approval: Ana's unpaid Sagada booking asks nothing of the organizer.
    expect(organizerRequests(s, "u_org2")).toEqual([]);
  });

  it("lists joiner changes to answer", () => {
    const s = fresh();
    const cara = s.bookings.find((b) => b.packageId === "pk_sagada" && b.status === "confirmed")!;
    cara.swap = { index: 0, name: "New Joiner", birthdate: "1990-01-01", requestedAt: NOW.toISOString() };
    expect(organizerRequests(s, "u_org2")).toMatchObject([{ kind: "swap", view: { booking: { id: cara.id } } }]);
  });
});

describe("cancelKind and refund origin (never parsed from text)", () => {
  it("traveler cancel", () => {
    const s = fresh();
    const pending = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "awaiting_payment")!;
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
    expect(n.refunds.some((r) => r.bookingId === ana.id)).toBe(false);
  });

  it("traveler cancel for credit", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const n = cancelForCredit(s, { bookingId: ana.id, travelerId: "u_ana" }, NOW);
    expect(n.bookings.find((b) => b.id === ana.id)!.cancelKind).toBe("traveler");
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
