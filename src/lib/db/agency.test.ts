import { describe, expect, it } from "vitest";
import {
  approvePackage,
  reconcile,
  requestBooking,
  requestRefund,
  respondToDateChange,
  submitReceipt,
  submitVerificationDocs,
} from "./actions";
import { endOfDay, minimumStatus, missingForPublish } from "./rules";
import { createSeed } from "./seed";
import { bookingView, tripView } from "./selectors";
import { notificationsFor } from "./phase5-selectors";
import type { DbState } from "./types";

// Changes from the travel-agency interview: minimum joiners, date changes the traveler answers,
// automatic reminders, birth dates, a DOT document.
const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ADMIN = "u_admin";
const ORG1 = "u_org1";
const anaConfirmed = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
const titles = (s: DbState, userId: string) => notificationsFor(s, userId).map((n) => n.title);

describe("minimum joiners", () => {
  it("is optional, and must be a whole number not above total slots", () => {
    const c = structuredClone(fresh().packages.find((p) => p.id === "pk_siargao")!.content);
    expect(missingForPublish(c)).toEqual([]);
    expect(missingForPublish({ ...c, minSlots: 5 })).toEqual([]);
    expect(missingForPublish({ ...c, minSlots: 0 }).join()).toMatch(/minimum/);
    expect(missingForPublish({ ...c, minSlots: 2.5 }).join()).toMatch(/minimum/);
    expect(missingForPublish({ ...c, minSlots: c.totalSlots + 1 }).join()).toMatch(/minimum/);
  });

  it("reports joined, needed and reached", () => {
    const s = fresh();
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    pkg.content.minSlots = 10;
    const m = minimumStatus(pkg, s.bookings, s.payments);
    expect(m.min).toBe(10);
    expect(m.reached).toBe(false);
    expect(m.needed).toBe(10 - m.taken);
    expect(tripView(s, "pk_siargao")!.minReached).toBe(false);
    pkg.content.minSlots = m.taken;
    expect(tripView(s, "pk_siargao")!.minReached).toBe(true);
    pkg.content.minSlots = undefined;
    expect(tripView(s, "pk_siargao")!.minSlots).toBeNull();
    expect(tripView(s, "pk_siargao")!.minReached).toBe(true);
  });

  it("warns the organizer once when the minimum is not reached close to departure", () => {
    const s = fresh();
    s.packages.find((p) => p.id === "pk_siargao")!.content.minSlots = 11;
    const early = reconcile(s, NOW); // more than 14 days out: no warning
    expect(titles(early, ORG1)).not.toContain("Minimum joiners not reached");
    const close = new Date("2027-01-13T02:00:00Z");
    const a = reconcile(early, close);
    expect(titles(a, ORG1).filter((t) => t === "Minimum joiners not reached").length).toBe(1);
    const b = reconcile(a, new Date("2027-01-14T02:00:00Z"));
    expect(titles(b, ORG1).filter((t) => t === "Minimum joiners not reached").length).toBe(1);
  });

  it("does not warn when the minimum is reached", () => {
    const s = fresh();
    s.packages.find((p) => p.id === "pk_siargao")!.content.minSlots = 3;
    const a = reconcile(s, new Date("2027-01-13T02:00:00Z"));
    expect(titles(a, ORG1)).not.toContain("Minimum joiners not reached");
  });
});

describe("a date change the traveler answers", () => {
  const moved = (s: DbState) => {
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    pkg.pendingEdit = { ...structuredClone(pkg.content), startDate: "2027-02-09", endDate: "2027-02-12", balanceDueDate: "2027-01-10" };
    return approvePackage(s, { adminId: ADMIN, packageId: "pk_siargao" }, NOW);
  };

  it("opens a choice for everyone who booked, and notifies them", () => {
    const s = moved(fresh());
    const ana = anaConfirmed(s);
    expect(ana.dateChange?.status).toBe("open");
    expect(ana.dateChange?.oldStart).toBe("2027-01-24");
    expect(ana.dateChange?.newStart).toBe("2027-02-09");
    expect(titles(s, "u_ana")).toContain("The trip dates changed");
    expect(bookingView(s, ana.id)!.nextAction.kind).toBe("respond_dates");
    expect(bookingView(s, ana.id)!.nextRequired).toBeNull();
  });

  it("does not open a choice when only the price changed", () => {
    const s = fresh();
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    pkg.pendingEdit = { ...structuredClone(pkg.content), pricePerSeat: 12000 };
    const n = approvePackage(s, { adminId: ADMIN, packageId: "pk_siargao" }, NOW);
    expect(n.bookings.some((b) => b.dateChange)).toBe(false);
  });

  it("blocks paying and refund requests until the traveler answers", () => {
    const s = moved(fresh());
    const ana = anaConfirmed(s);
    expect(() => submitReceipt(s, { bookingId: ana.id, travelerId: "u_ana", method: "gcash", referenceNumber: "REF1", receiptName: "r.jpg", receiptData: null }, NOW)).toThrow(/dates changed/i);
    expect(() => requestRefund(s, { bookingId: ana.id, travelerId: "u_ana", reason: "Changed plans" }, NOW)).toThrow(/dates changed/i);
  });

  it("accepting keeps the booking, adopts the new balance date and tells the organizer", () => {
    const s = moved(fresh());
    const ana = anaConfirmed(s);
    const n = respondToDateChange(s, { bookingId: ana.id, travelerId: "u_ana", accept: true }, NOW);
    const b = n.bookings.find((x) => x.id === ana.id)!;
    expect(b.status).toBe("confirmed");
    expect(b.dateChange?.status).toBe("accepted");
    expect(b.balanceDueDate).toBe("2027-01-10");
    expect(titles(n, ORG1)).toContain("New dates accepted");
    expect(() => respondToDateChange(n, { bookingId: ana.id, travelerId: "u_ana", accept: false }, NOW)).toThrow(/no date change/i);
  });

  it("declining cancels the booking and approves a full refund of what was paid", () => {
    const s = moved(fresh());
    const ana = anaConfirmed(s);
    const paid = bookingView(s, ana.id)!.paid;
    expect(paid).toBeGreaterThan(0);
    const n = respondToDateChange(s, { bookingId: ana.id, travelerId: "u_ana", accept: false }, NOW);
    const b = n.bookings.find((x) => x.id === ana.id)!;
    expect(b.status).toBe("cancelled");
    expect(b.cancelKind).toBe("dates");
    const rf = n.refunds.filter((r) => r.bookingId === ana.id);
    expect(rf.length).toBe(1);
    expect(rf[0].status).toBe("organizer_approved");
    expect(rf[0].amount).toBe(paid);
    expect(titles(n, ORG1)).toContain("Joiner cancelled after the date change");
  });

  it("declining with nothing paid just cancels; the unpaid booking held no slots", () => {
    let s = fresh();
    const r = requestBooking(s, { packageId: "pk_siargao", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    s = moved(r.state);
    const before = tripView(s, "pk_siargao")!.slotsLeft;
    const n = respondToDateChange(s, { bookingId: r.bookingId, travelerId: "u_ben", accept: false }, NOW);
    expect(n.refunds.some((x) => x.bookingId === r.bookingId)).toBe(false);
    expect(n.bookings.find((b) => b.id === r.bookingId)!.status).toBe("cancelled");
    expect(tripView(n, "pk_siargao")!.slotsLeft).toBe(before);
  });

  it("only the traveler can answer", () => {
    const s = moved(fresh());
    const ana = anaConfirmed(s);
    expect(() => respondToDateChange(s, { bookingId: ana.id, travelerId: "u_ben", accept: true }, NOW)).toThrow(/not your booking/i);
  });
});

describe("automatic reminders", () => {
  it("balance due soon goes out once, three days before the due date", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const at = new Date(endOfDay(ana.balanceDueDate).getTime() - 2 * 24 * 60 * 60 * 1000);
    const a = reconcile(s, at);
    expect(titles(a, "u_ana").filter((t) => t === "Balance due soon").length).toBe(1);
    const b = reconcile(a, new Date(at.getTime() + 60 * 60 * 1000));
    expect(titles(b, "u_ana").filter((t) => t === "Balance due soon").length).toBe(1);
  });

  it("no balance reminder while a receipt is waiting for review", () => {
    const s = fresh();
    const ana = anaConfirmed(s);
    const withReceipt = submitReceipt(s, { bookingId: ana.id, travelerId: "u_ana", method: "gcash", referenceNumber: "REF1", receiptName: "r.jpg", receiptData: null }, NOW);
    const at = new Date(endOfDay(ana.balanceDueDate).getTime() - 2 * 24 * 60 * 60 * 1000);
    expect(titles(reconcile(withReceipt, at), "u_ana")).not.toContain("Balance due soon");
  });

  it("the trip reminders go out a week before and the day before, once each", () => {
    const s = fresh();
    // Ana's balance would be forfeited a week before departure; these reminders are for a booking that is paid up.
    s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!.plan = "full";
    const a = reconcile(s, new Date("2027-01-18T02:00:00Z")); // 6 days before 24 January
    expect(titles(a, "u_ana").some((t) => /leaves in \d+ days/.test(t))).toBe(true);
    const a2 = reconcile(a, new Date("2027-01-19T02:00:00Z"));
    expect(titles(a2, "u_ana").filter((t) => /leaves in \d+ days/.test(t)).length).toBe(1);
    const b = reconcile(a2, new Date("2027-01-23T02:00:00Z")); // the day before
    expect(titles(b, "u_ana").filter((t) => t === "Your trip leaves tomorrow").length).toBe(1);
    const c = reconcile(b, new Date("2027-01-23T06:00:00Z"));
    expect(titles(c, "u_ana").filter((t) => t === "Your trip leaves tomorrow").length).toBe(1);
  });

  it("no trip reminder for a booking that is not confirmed", () => {
    const s = fresh();
    const r = requestBooking(s, { packageId: "pk_pulag", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    const a = reconcile(r.state, new Date("2027-01-27T02:00:00Z"));
    expect(titles(a, "u_ben").some((t) => /leaves/.test(t))).toBe(false);
  });
});

describe("traveler birth dates and the DOT document", () => {
  const input = (dates: string[], names = ["Ben Lim"]) => ({ packageId: "pk_pulag", travelerId: "u_ben", travelerNames: names, travelerBirthdates: dates, plan: "full" as const });

  it("a request needs a valid birth date for every traveler", () => {
    const s = fresh();
    expect(() => requestBooking(s, input([]), NOW)).toThrow(/birth date/i);
    expect(() => requestBooking(s, input(["not a date"]), NOW)).toThrow(/birth date/i);
    expect(() => requestBooking(s, input(["2999-01-01"]), NOW)).toThrow(/birth date/i);
    expect(() => requestBooking(s, input(["1995-01-01"], ["Ben Lim", "Ana Lim"]), NOW)).toThrow(/birth date/i);
    const ok = requestBooking(s, input(["1995-03-04", "2018-06-09"], ["Ben Lim", "Ana Lim"]), NOW);
    expect(ok.state.bookings.find((b) => b.id === ok.bookingId)!.travelerBirthdates).toEqual(["1995-03-04", "2018-06-09"]);
  });

  it("an organizer can add a DOT accreditation document, and it is optional", () => {
    const s = fresh();
    const o = s.organizers.find((x) => x.verification !== "verified")!;
    const a = submitVerificationDocs(s, { organizerId: o.userId, idDocName: "id.jpg", permitDocName: "permit.pdf", dotDocName: "dot.pdf" }, NOW);
    expect(a.organizers.find((x) => x.userId === o.userId)!.dotDocName).toBe("dot.pdf");
    const b = submitVerificationDocs(s, { organizerId: o.userId, idDocName: "id.jpg", permitDocName: "permit.pdf" }, NOW);
    expect(b.organizers.find((x) => x.userId === o.userId)!.dotDocName).toBeNull();
  });
});
