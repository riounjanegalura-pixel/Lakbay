import { describe, expect, it } from "vitest";
import { cancelForCredit, rescheduleDeparture, respondToDateChange } from "./actions";
import { bookingRefundEligibility, endOfDay } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState, Package } from "./types";

// Client rule: a traveler who declines new dates gets back everything paid, whatever the booking's refund terms.
const NOW = new Date("2026-12-01T02:00:00Z");
const plus = (date: string, d: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + d * 86_400_000).toISOString().slice(0, 10);

function moved(terms: Partial<Package["content"]>) {
  const s: DbState = createSeed(NOW);
  const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
  const pkg = s.packages.find((p) => p.id === ana.packageId)!;
  Object.assign(pkg.content, terms);
  ana.refundTerms = { refundable: pkg.content.refundable, refundDaysBefore: pkg.content.refundDaysBefore, refundPolicy: pkg.content.refundPolicy };
  const c = pkg.content;
  const next = rescheduleDeparture(
    s,
    { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(c.startDate, 10), endDate: plus(c.endDate, 10), reason: "Typhoon" },
    NOW,
  );
  return { s: next, id: ana.id, pkgId: pkg.id, organizerId: pkg.organizerId };
}
const decline = (m: ReturnType<typeof moved>) => respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept: false }, NOW);

describe.each([
  ["non-refundable package", { refundable: false }],
  ["refund window already closed", { refundable: true, refundDaysBefore: 90 }],
  ["inside the refund window", { refundable: true, refundDaysBefore: 7 }],
])("cancelling after a reschedule: %s", (_, terms) => {
  it("refunds everything paid, waiting for Lakbay, and frees the seats", () => {
    const m = moved(terms);
    const before = bookingView(m.s, m.id)!;
    expect(before.paid).toBeGreaterThan(0);
    expect(before.dateRefund).toBe(true);
    const n = decline(m);
    const v = bookingView(n, m.id)!;
    expect(v.booking.status).toBe("cancelled");
    expect(n.refunds.find((r) => r.bookingId === m.id)).toMatchObject({ status: "approved", amount: before.paid });
    expect(v.seatGivenUp).toBe(false);
    expect(v.trip.slotsLeft).toBe(before.trip.slotsLeft + v.booking.seats);
  });

  it("tells the traveler up front that cancelling brings a full refund", () => {
    const m = moved(terms);
    const body = m.s.notifications.find((x) => x.userId === "u_ana" && x.title === "The trip dates changed")!.body;
    expect(body).toMatch(/full refund/i);
  });

  it("can still accept the new dates", () => {
    const m = moved(terms);
    const n = respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept: true }, NOW);
    expect(n.bookings.find((b) => b.id === m.id)!.status).toBe("confirmed");
  });
});

// The client's rule: the window counts from the date the traveler booked, because suppliers may already be paid.
describe("the refund window follows the new departure", () => {
  // Old date 2027-01-24 less 60 days has passed on NOW; the new date, 100 days later, would reopen it.
  function movedFar(refundDaysBefore: number | undefined) {
    const s: DbState = createSeed(NOW);
    const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.status === "confirmed")!;
    const pkg = s.packages.find((p) => p.id === ana.packageId)!;
    Object.assign(pkg.content, { refundable: true, refundDaysBefore });
    ana.refundTerms = { refundable: true, refundDaysBefore, refundPolicy: pkg.content.refundPolicy };
    const c = pkg.content;
    const next = rescheduleDeparture(
      s,
      { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(c.startDate, 100), endDate: plus(c.endDate, 100), reason: "Typhoon" },
      NOW,
    );
    return { s: next, id: ana.id, oldStart: c.startDate };
  }
  const answer = (m: { s: DbState; id: string }, accept: boolean) => respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept }, NOW);

  it("declining still refunds everything when the window had closed against the old date", () => {
    const m = movedFar(60);
    const paid = bookingView(m.s, m.id)!.paid;
    expect(answer(m, false).refunds.find((r) => r.bookingId === m.id)).toMatchObject({ amount: paid });
  });

  it("reopens a closed window immediately and keeps the new deadline after acceptance", () => {
    const m = movedFar(60);
    const deadline = plus(m.oldStart, 40);
    for (const state of [m.s, answer(m, true)]) {
      const b = state.bookings.find((b) => b.id === m.id)!;
      const c = state.packages.find((p) => p.id === b.packageId)!.content;
      expect(bookingRefundEligibility(b, c, endOfDay(deadline))).toEqual({ kind: "eligible", deadline });
      expect(bookingRefundEligibility(b, c, new Date(endOfDay(deadline).getTime() + 1))).toEqual({ kind: "closed", deadline });
    }
    const n = cancelForCredit(answer(m, true), { bookingId: m.id, travelerId: "u_ana", reason: "Cannot go" }, NOW);
    expect(n.credits.some((c) => c.sourceBookingId === m.id)).toBe(true);
  });

  it("with no day limit, a refund stays open until the trip actually starts", () => {
    const m = movedFar(undefined);
    const accepted = answer(m, true);
    const afterOldDate = new Date(`${plus(m.oldStart, 5)}T02:00:00Z`);
    const n = cancelForCredit(accepted, { bookingId: m.id, travelerId: "u_ana", reason: "Cannot go" }, afterOldDate);
    expect(n.credits.some((c) => c.sourceBookingId === m.id)).toBe(true);
  });
});

describe("declining new dates and taking cash", () => {
  it("saves the GCash number given in the same step, so nothing is asked again after cancelling", () => {
    const m = moved({ refundable: false });
    const n = respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept: false, choice: "refund", refundGcash: "0917 123 4567" }, NOW);
    expect(n.bookings.find((b) => b.id === m.id)?.refundGcash).toBe("09171234567");
    expect(n.refunds.find((r) => r.bookingId === m.id)?.status).toBe("approved");
  });

  it("refuses a number that is not a GCash number and leaves the booking as it was", () => {
    const m = moved({ refundable: false });
    expect(() => respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept: false, choice: "refund", refundGcash: "123" }, NOW)).toThrow(/number/i);
    expect(m.s.bookings.find((b) => b.id === m.id)?.status).toBe("confirmed");
  });
});
