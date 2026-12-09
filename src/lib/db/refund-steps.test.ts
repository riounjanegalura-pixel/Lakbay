import { describe, expect, it } from "vitest";
import {
  approveBooking,
  approveRefund,
  cancelDeparture,
  cancelOverdueBooking,
  recordRefund,
  rejectRefund,
  releasePayout,
  releaseSeat,
  requestBooking,
  requestRefund,
  rescheduleDeparture,
  respondToDateChange,
  submitReceipt,
  verifyReceipt,
} from "./actions";
import { GRACE_MS, endOfDay, manilaDate, refundAfterFee, releaseDate } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const PKG = "pk_refunds";
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** Ben's confirmed booking on a ₱2,000 trip (₱500 down) in 60 days, with `paid` verified. */
function setup(paid: 500 | 2000 = 2000, content: { refundable?: boolean; processingFeePercent?: number } = {}) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG };
  pkg.content = {
    ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 500,
    refundable: undefined, refundDaysBefore: undefined, processingFeePercent: undefined, ...content,
  };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  const admin = s.users.find((u) => u.role === "admin")!;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
  const plan = paid === 2000 ? "full" : "down_plus_balance";
  const r = requestBooking(s, { packageId: PKG, travelerId: ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan }, NOW);
  let state = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  state = submitReceipt(state, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
  state = verifyReceipt(state, { paymentId: state.payments.at(-1)!.id, adminId: admin.id, amountReceived: paid }, NOW);
  return { s: state, id: r.bookingId, ben: ben.id, admin: admin.id, org: pkg.organizerId };
}
type X = ReturnType<typeof setup>;
const refund = (x: X, s: DbState) => s.refunds.filter((r) => r.bookingId === x.id).at(-1)!;
const ask = (x: X, s = x.s) => requestRefund(s, { bookingId: x.id, travelerId: x.ben, reason: "Cannot go" }, NOW);
const approve = (x: X, s: DbState, actorId: string) => approveRefund(s, { refundId: refund(x, s).id, actorId }, NOW);
const record = (x: X, s: DbState, actorId: string, reference = "GC-9") => recordRefund(s, { refundId: refund(x, s).id, actorId, reference }, NOW);
const approved = (x: X, s = x.s) => approve(x, approve(x, ask(x, s), x.org), x.admin);
const cancelTrip = (x: X, s = x.s) => cancelDeparture(s, { packageId: PKG, organizerId: x.org, reason: "Boat broke" }, NOW);

describe("processing fee", () => {
  it("rounds to whole pesos", () => {
    expect(refundAfterFee(2000, 10)).toBe(1800);
    expect(refundAfterFee(1005, 10)).toBe(904);
    expect(refundAfterFee(500, 0)).toBe(500);
  });

  it("is kept when the traveler cancels in the window, 10% unless the package says otherwise", () => {
    const x = setup();
    expect(refund(x, ask(x))).toMatchObject({ amount: 1800, status: "requested" });
    const own = setup(2000, { processingFeePercent: 25 });
    expect(refund(own, ask(own)).amount).toBe(1500);
  });

  it("is not taken off the down payment: it is kept when the balance was never paid", () => {
    const x = setup(500);
    const at = new Date(endOfDay(day(30)).getTime() + GRACE_MS);
    const s = cancelOverdueBooking(x.s, { bookingId: x.id, organizerId: x.org, reason: "No balance" }, at);
    expect(s.refunds.some((r) => r.bookingId === x.id)).toBe(false);
  });
});

describe("everything paid comes back", () => {
  it("when the organizer cancels, with the organizer step already done", () => {
    const x = setup();
    expect(refund(x, cancelTrip(x))).toMatchObject({ amount: 2000, status: "organizer_approved" });
  });

  it("when the traveler declines new dates, even on a non-refundable booking", () => {
    const x = setup(2000, { refundable: false });
    const moved = rescheduleDeparture(x.s, { packageId: PKG, organizerId: x.org, startDate: day(90), endDate: day(92), reason: "Typhoon" }, NOW);
    const s = respondToDateChange(moved, { bookingId: x.id, travelerId: x.ben, accept: false }, NOW);
    expect(refund(x, s)).toMatchObject({ amount: 2000, status: "organizer_approved" });
    expect(s.bookings.find((b) => b.id === x.id)!.seatsKept).toBeUndefined();
  });

  it("when a traveler who gave up a seat sees the whole trip cancelled", () => {
    const x = setup(2000, { refundable: false });
    const gaveUp = releaseSeat(x.s, { bookingId: x.id, travelerId: x.ben }, NOW);
    expect(refund(x, cancelTrip(x, gaveUp))).toMatchObject({ amount: 2000, status: "organizer_approved" });
  });

  it("raises a refund Lakbay already approved and sends it back for approval", () => {
    const x = setup();
    const s = cancelTrip(x, approved(x));
    expect(s.refunds.filter((r) => r.bookingId === x.id)).toHaveLength(1);
    expect(refund(x, s)).toMatchObject({ amount: 2000, status: "organizer_approved" });
  });
});

describe("two approvals", () => {
  it("goes organizer first, then Lakbay", () => {
    const x = setup();
    const asked = ask(x);
    expect(() => approve(x, asked, x.admin)).toThrow(/organizer/i);
    const first = approve(x, asked, x.org);
    expect(refund(x, first).status).toBe("organizer_approved");
    expect(() => approve(x, first, x.org)).toThrow(/Lakbay/);
    const second = approve(x, first, x.admin);
    expect(refund(x, second)).toMatchObject({ status: "approved", amount: 1800 });
    expect(() => approve(x, second, x.admin)).toThrow();
  });

  it("says who rejected, and why", () => {
    const x = setup();
    const asked = ask(x);
    const byOrg = rejectRefund(asked, { refundId: refund(x, asked).id, actorId: x.org, reason: "Too late for the van" }, NOW);
    expect(refund(x, byOrg)).toMatchObject({ status: "rejected", rejectedBy: "organizer", decisionNote: "Too late for the van" });
    const first = approve(x, ask(x), x.org);
    const byAdmin = rejectRefund(first, { refundId: refund(x, first).id, actorId: x.admin, reason: "Not eligible" }, NOW);
    expect(refund(x, byAdmin).rejectedBy).toBe("admin");
    expect(() => rejectRefund(first, { refundId: refund(x, first).id, actorId: x.org, reason: "x" }, NOW)).toThrow();
  });
});

describe("sending the money", () => {
  it("is recorded by Lakbay before release, with a reference", () => {
    const x = setup();
    const s = approved(x);
    expect(() => record(x, s, x.org)).toThrow();
    expect(() => record(x, s, x.admin, "  ")).toThrow(/reference/i);
    expect(refund(x, record(x, s, x.admin))).toMatchObject({ status: "recorded", reference: "GC-9" });
  });

  it("is recorded by the organizer after release", () => {
    const x = setup();
    const c = x.s.packages.find((p) => p.id === PKG)!.content;
    const after = new Date(endOfDay(releaseDate(x.s.bookings.find((b) => b.id === x.id)!, c)).getTime() + 1);
    const released = releasePayout(x.s, { adminId: x.admin, bookingId: x.id }, after);
    const s = cancelTrip(x, released);
    const ok = approve(x, s, x.admin);
    expect(() => record(x, ok, x.admin)).toThrow();
    expect(refund(x, record(x, ok, x.org))).toMatchObject({ status: "recorded", amount: 2000 });
  });
});

describe("next step shown to the traveler", () => {
  it("says who the refund is waiting on", () => {
    const x = setup();
    const next = (s: DbState) => bookingView(s, x.id)!.nextAction;
    const asked = ask(x);
    expect(next(asked)).toMatchObject({ waitingOn: "organizer" });
    const first = approve(x, asked, x.org);
    expect(next(first)).toMatchObject({ waitingOn: "lakbay", detail: expect.stringMatching(/Lakbay/) });
    expect(next(approve(x, first, x.admin))).toMatchObject({ waitingOn: "lakbay", detail: expect.stringMatching(/Lakbay sends/) });
  });
});
