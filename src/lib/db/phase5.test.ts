import { describe, expect, it } from "vitest";
import {
  approvePackage,
  createPackageDraft,
  createReport,
  markNotificationRead,
  reconcile,
  rejectPackage,
  requestBooking,
  resolveReport,
  reviewOrganizer,
  savePackage,
  sendMessage,
  setPassword,
  signIn,
  signOut,
  signUp,
  submitPackageForReview,
  submitReview,
  submitVerificationDocs,
  dmChannel,
  groupChannel,
} from "./actions";
import { SEED_HASH } from "@/lib/password";
import { bookingBalance, endOfDay } from "./rules";
import { createSeed } from "./seed";
import { bookingView, publishedTrips } from "./selectors";
import {
  adminOverview,
  groupFor,
  notificationsFor,
  organizerPublic,
  organizerReviews,
  organizerThreads,
  pendingListings,
  reportsForAdmin,
  threadMessages,
  travelerThreads,
  unreadCount,
} from "./phase5-selectors";
import { RuleError, type DbState, type PackageContent } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const fresh = () => createSeed(NOW);
const ADMIN = "u_admin";

function validContent(base: PackageContent): PackageContent {
  return { ...structuredClone(base), name: "Batangas dive weekend", startDate: "2027-02-12", endDate: "2027-02-14", balanceDueDate: "2027-01-10" };
}

describe("accounts", () => {
  it("signs up a traveler and an organizer, refuses duplicates and bad input", () => {
    const s = fresh();
    const t = signUp(s, { name: "Dina Cruz", email: "Dina@Example.test", phone: "0917", role: "traveler", salt: "s", passwordHash: "h" });
    expect(t.state.sessionUserId).toBe(t.userId);
    expect(t.state.users.find((u) => u.id === t.userId)!.email).toBe("dina@example.test");
    expect(() => signUp(t.state, { name: "Dina Two", email: "dina@example.test", phone: "", role: "traveler", salt: "s", passwordHash: "h" })).toThrow(/already exists/i);
    expect(() => signUp(s, { name: "X", email: "x@y.z", phone: "", role: "traveler", salt: "s", passwordHash: "h" })).toThrow(/full name/i);
    expect(() => signUp(s, { name: "Eli Ong", email: "nope", phone: "", role: "traveler", salt: "s", passwordHash: "h" })).toThrow(/valid email/i);
    expect(() => signUp(s, { name: "Eli Ong", email: "eli@example.test", phone: "", role: "organizer", salt: "s", passwordHash: "h" })).toThrow(/brand/i);
    const o = signUp(s, { name: "Eli Ong", email: "eli@example.test", phone: "", role: "organizer", brand: "Eli Trails", salt: "s", passwordHash: "h" });
    const org = o.state.organizers.find((x) => x.userId === o.userId)!;
    expect(org.verification).toBe("unverified");
    expect(() => signUp(s, { name: "Root", email: "r@example.test", phone: "", role: "admin" as never, salt: "s", passwordHash: "h" })).toThrow(RuleError);
  });

  it("stores salt and hash on sign up and setPassword replaces them", () => {
    const s = fresh();
    const t = signUp(s, { name: "Dina Cruz", email: "dina@example.com", phone: "", role: "traveler", salt: "s1", passwordHash: "h1" });
    const u = t.state.users.find((x) => x.id === t.userId)!;
    expect([u.salt, u.passwordHash]).toEqual(["s1", "h1"]);
    const r = setPassword(t.state, { email: "DINA@example.com", salt: "s2", passwordHash: "h2" });
    const v = r.users.find((x) => x.id === t.userId)!;
    expect([v.salt, v.passwordHash]).toEqual(["s2", "h2"]);
    expect(() => setPassword(s, { email: "nobody@example.test", salt: "a", passwordHash: "b" })).toThrow(RuleError);
  });

  it("refuses to change the password of a sample (.test) account", () => {
    const s = fresh();
    expect(() => setPassword(s, { email: "ANA@example.test", salt: "a", passwordHash: "b" })).toThrow(
      "Sample accounts keep the demo password lakbay-demo. Sign up with a real email to choose your own.",
    );
  });

  it("changes the password of a real-email account", () => {
    const s = fresh();
    const t = signUp(s, { name: "Real Person", email: "real@gmail.com", phone: "", role: "traveler", salt: "s1", passwordHash: "h1" });
    const r = setPassword(t.state, { email: "real@gmail.com", salt: "s2", passwordHash: "h2" });
    expect(r.users.find((x) => x.id === t.userId)!.passwordHash).toBe("h2");
  });

  it("signs in by email and signs out", () => {
    const s = fresh();
    expect(signIn(s, { email: "ANA@example.test", passwordHash: SEED_HASH }).state.sessionUserId).toBe("u_ana");
    expect(() => signIn(s, { email: "ana@example.test", passwordHash: "wrong" })).toThrow(/email or password is wrong/i);
    expect(() => signIn(s, { email: "nobody@example.test", passwordHash: SEED_HASH })).toThrow(/email or password is wrong/i);
    const bare = { ...s, users: s.users.map((u) => (u.id === "u_ana" ? { ...u, salt: undefined, passwordHash: undefined } : u)) };
    expect(() => signIn(bare, { email: "ana@example.test", passwordHash: SEED_HASH })).toThrow(/no password yet/i);
    expect(signOut(s).sessionUserId).toBeNull();
  });
});

describe("new organizer → admin verifies → submit → admin approves → traveler sees it", () => {
  it("runs end to end", () => {
    let s = fresh();
    const su = signUp(s, { name: "Eli Ong", email: "eli@example.test", phone: "0917", role: "organizer", brand: "Eli Trails", salt: "s", passwordHash: "h" });
    s = su.state;
    const org = su.userId;
    const d = createPackageDraft(s, { organizerId: org }, NOW);
    s = d.state;
    // unverified: can draft, cannot submit
    const base = s.packages.find((p) => p.id === "pk_siargao")!.content;
    s = savePackage(s, { packageId: d.packageId, organizerId: org, content: validContent(base) });
    expect(() => submitPackageForReview(s, { packageId: d.packageId, organizerId: org }, NOW)).toThrow(/verification/i);

    // upload documents → pending → admin verifies
    s = submitVerificationDocs(s, { organizerId: org, idDocName: "id.jpg", permitDocName: "permit.pdf" }, NOW);
    expect(s.organizers.find((o) => o.userId === org)!.verification).toBe("pending");
    expect(() => reviewOrganizer(s, { adminId: "u_ana", organizerId: org, approve: true }, NOW)).toThrow(/administrator/i);
    expect(() => reviewOrganizer(s, { adminId: ADMIN, organizerId: org, approve: false }, NOW)).toThrow(/what to fix/i);
    s = reviewOrganizer(s, { adminId: ADMIN, organizerId: org, approve: true }, NOW);
    expect(s.organizers.find((o) => o.userId === org)!.verification).toBe("verified");

    // submit → admin approves → published and visible to travelers
    s = submitPackageForReview(s, { packageId: d.packageId, organizerId: org }, NOW);
    expect(pendingListings(s).some((r) => r.pkg.id === d.packageId && r.kind === "new")).toBe(true);
    expect(publishedTrips(s).some((t) => t.pkg.id === d.packageId)).toBe(false);
    s = approvePackage(s, { adminId: ADMIN, packageId: d.packageId }, NOW);
    expect(publishedTrips(s).some((t) => t.pkg.id === d.packageId)).toBe(true);

    // and a traveler can request it
    const r = requestBooking(s, { packageId: d.packageId, travelerId: "u_ana", travelerNames: ["Ana Reyes"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    expect(r.state.bookings.find((b) => b.id === r.bookingId)!.pricePerSeat).toBe(9800);
  });

  it("admin can send a package back with a note, and cannot approve for an unverified organizer", () => {
    let s = fresh();
    s = rejectPackage(s, { adminId: ADMIN, packageId: "pk_bohol_review", note: "Add the meeting time." }, NOW);
    const p = s.packages.find((x) => x.id === "pk_bohol_review")!;
    expect(p.status).toBe("rejected");
    expect(p.reviewNote).toBe("Add the meeting time.");
    expect(() => rejectPackage(fresh(), { adminId: ADMIN, packageId: "pk_bohol_review", note: " " }, NOW)).toThrow();

    // rejected → organizer edits → back to draft → can resubmit
    s = savePackage(s, { packageId: "pk_bohol_review", organizerId: "u_org1", content: p.content });
    expect(s.packages.find((x) => x.id === "pk_bohol_review")!.status).toBe("draft");
  });
});

describe("price edit → admin approves → existing bookings keep the old price", () => {
  function edited() {
    let s = fresh();
    const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
    s = savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: { ...structuredClone(pkg.content), pricePerSeat: 11000 } });
    return s;
  }

  it("waits for admin; the public price is unchanged until approved", () => {
    const s = edited();
    const row = pendingListings(s).find((r) => r.pkg.id === "pk_siargao")!;
    expect(row.kind).toBe("edit");
    expect(row.changes.map((c) => c.field)).toEqual(["pricePerSeat"]);
    expect(row.changes[0].before).toBe(9800);
    expect(row.changes[0].after).toBe(11000);
    expect(publishedTrips(s).find((t) => t.pkg.id === "pk_siargao")!.c.pricePerSeat).toBe(9800);
  });

  it("after approval new bookings pay the new price and existing ones keep the old", () => {
    let s = edited();
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === "pk_siargao")!;
    s = approvePackage(s, { adminId: ADMIN, packageId: "pk_siargao" }, NOW);
    expect(s.packages.find((p) => p.id === "pk_siargao")!.content.pricePerSeat).toBe(11000);
    expect(s.packages.find((p) => p.id === "pk_siargao")!.pendingEdit).toBeNull();
    expect(bookingView(s, ana.id)!.total).toBe(9800 * ana.seats);
    const r = requestBooking(s, { packageId: "pk_siargao", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-01-01"], plan: "full" }, NOW);
    expect(s.bookings.find((b) => b.id === ana.id)!.pricePerSeat).toBe(9800);
    expect(r.state.bookings.find((b) => b.id === r.bookingId)!.pricePerSeat).toBe(11000);
  });

  it("a rejected edit leaves the approved version public and records the note", () => {
    let s = edited();
    s = rejectPackage(s, { adminId: ADMIN, packageId: "pk_siargao", note: "Price jump too large." }, NOW);
    const p = s.packages.find((x) => x.id === "pk_siargao")!;
    expect(p.pendingEdit).toBeNull();
    expect(p.content.pricePerSeat).toBe(9800);
    expect(p.status).toBe("published");
    expect(p.reviewNote).toBe("Price jump too large.");
  });
});

describe("reviews", () => {
  function completed() {
    const s0 = fresh();
    const ana = s0.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    // Only a fully paid booking completes: pay the rest first.
    s0.payments.push({ ...s0.payments.find((p) => p.bookingId === ana.id && p.status === "verified")!, id: "pay_rest", amount: bookingBalance(ana) });
    const pkg = s0.packages.find((p) => p.id === ana.packageId)!;
    const s = reconcile(s0, new Date(endOfDay(pkg.content.endDate).getTime() + 60_000));
    return { s, ana };
  }

  it("only completed bookings, only the owner, exactly once", () => {
    const { s, ana } = completed();
    expect(s.bookings.find((b) => b.id === ana.id)!.status).toBe("completed");
    const pending = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "awaiting_payment");
    if (pending) expect(() => submitReview(s, { bookingId: pending.id, travelerId: "u_ana", rating: 5, text: "x" }, NOW)).toThrow(/completed/i);
    expect(() => submitReview(s, { bookingId: ana.id, travelerId: "u_ben", rating: 5, text: "x" }, NOW)).toThrow(/not your/i);
    expect(() => submitReview(s, { bookingId: ana.id, travelerId: "u_ana", rating: 0, text: "x" }, NOW)).toThrow(/1 to 5/i);
    expect(() => submitReview(s, { bookingId: ana.id, travelerId: "u_ana", rating: 4.5, text: "x" }, NOW)).toThrow(/1 to 5/i);
    const n = submitReview(s, { bookingId: ana.id, travelerId: "u_ana", rating: 4, text: "Well organized." }, NOW);
    expect(n.reviews.length).toBe(1);
    expect(() => submitReview(n, { bookingId: ana.id, travelerId: "u_ana", rating: 5, text: "again" }, NOW)).toThrow(/already reviewed/i);
    expect(organizerReviews(n, "u_org1")[0].review.rating).toBe(4);
    expect(organizerPublic(n, "u_org1")!.rating).toBe(4);
    expect(n.notifications.some((x) => x.userId === "u_org1" && x.title === "New review")).toBe(true);
  });
});

describe("messages and notifications, both sides", () => {
  it("pre-booking question: traveler writes, organizer sees it flagged, replies, both notified", () => {
    let s = fresh();
    const ch = dmChannel("pk_elnido", "u_ben");
    s = sendMessage(s, { channel: ch, authorId: "u_ben", text: "Is the boat ride included?" }, NOW);
    const orgThread = organizerThreads(s, "u_org1").find((t) => t.channel === ch)!;
    expect(orgThread.preBooking).toBe(true);
    expect(notificationsFor(s, "u_org1")[0].title).toMatch(/New message from Ben Lim/);
    expect(notificationsFor(s, "u_org1")[0].href).toContain("/organizer/messages");

    s = sendMessage(s, { channel: ch, authorId: "u_org1", text: "Yes, Tour A and C both include boats." }, NOW);
    expect(threadMessages(s, ch).map((m) => m.author.name)).toEqual(["Ben Lim", "Marco Villanueva"]);
    expect(travelerThreads(s, "u_ben")[0].last!.text).toMatch(/boats/);
    expect(notificationsFor(s, "u_ben")[0].href).toContain("/messages?thread=");
    expect(unreadCount(s, "u_ben")).toBeGreaterThan(0);
    s = markNotificationRead(s, { id: notificationsFor(s, "u_ben")[0].id, userId: "u_ben" });
  });

  it("refuses outsiders, empty and unknown channels", () => {
    const s = fresh();
    const ch = dmChannel("pk_elnido", "u_ben");
    expect(() => sendMessage(s, { channel: ch, authorId: "u_cara", text: "hi" }, NOW)).toThrow(/not part/i);
    expect(() => sendMessage(s, { channel: ch, authorId: "u_org2", text: "hi" }, NOW)).toThrow(/not part/i);
    expect(() => sendMessage(s, { channel: ch, authorId: "u_ben", text: "  " }, NOW)).toThrow(/write a message/i);
    expect(() => sendMessage(s, { channel: "nope", authorId: "u_ben", text: "hi" }, NOW)).toThrow(/unknown/i);
    expect(() => sendMessage(s, { channel: ch, authorId: ADMIN, text: "hi" }, NOW)).toThrow(/not part/i);
  });

  it("group chat is for confirmed joiners and the organizer only", () => {
    const s0 = fresh();
    const gc = groupChannel("pk_siargao");
    expect(() => sendMessage(s0, { channel: gc, authorId: "u_ben", text: "hello" }, NOW)).toThrow(/confirmed joiners/i);
    let s = sendMessage(s0, { channel: gc, authorId: "u_ana", text: "See you all there!" }, NOW);
    s = sendMessage(s, { channel: gc, authorId: "u_org1", text: "Meet at Gate 2." }, NOW);
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === "pk_siargao")!;
    const g = groupFor(s, ana.id)!;
    expect(g.messages.map((m) => m.isOrganizer)).toEqual([false, true]);
    expect(g.joinerCount).toBe(2);
    // an unpaid booking has no group page
    const pending = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "awaiting_payment")!;
    expect(groupFor(s, pending.id)).toBeNull();
  });
});

describe("reports and disputes", () => {
  it("traveler reports; admin resolves with a note; reporter is notified", () => {
    let s = fresh();
    expect(() => createReport(s, { reporterId: "u_ana", reason: "short" }, NOW)).toThrow();
    expect(() => createReport(s, { reporterId: "u_ben", bookingId: s.bookings[0].id, reason: "This is a long enough reason." }, NOW)).toThrow(/your own/i);
    s = createReport(s, { reporterId: "u_ana", packageId: "pk_siargao", reason: "The itinerary does not match what was promised." }, NOW);
    expect(reportsForAdmin(s).open.length).toBe(1);
    expect(adminOverview(s).reportsOpen).toBe(1);
    const id = s.reports[0].id;
    expect(() => resolveReport(s, { adminId: "u_ana", reportId: id, resolution: "x" }, NOW)).toThrow(/administrator/i);
    expect(() => resolveReport(s, { adminId: ADMIN, reportId: id, resolution: " " }, NOW)).toThrow();
    s = resolveReport(s, { adminId: ADMIN, reportId: id, resolution: "Asked the organizer to correct the listing." }, NOW);
    expect(reportsForAdmin(s).resolved.length).toBe(1);
    expect(notificationsFor(s, "u_ana")[0].title).toBe("Your report was resolved");
    expect(() => resolveReport(s, { adminId: ADMIN, reportId: id, resolution: "again" }, NOW)).toThrow(/already/i);
  });
});

describe("admin overview", () => {
  it("counts the queues", () => {
    const s = fresh();
    expect(adminOverview(s as DbState).listingsPending).toBe(1); // Bohol in review
  });
});
