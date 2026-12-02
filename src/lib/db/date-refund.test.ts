import { describe, expect, it } from "vitest";
import { releaseSeat, requestRefund, rescheduleDeparture, respondToDateChange } from "./actions";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState, Package } from "./types";

// After a reschedule, cancelling brings a refund only when the booking's own terms still give one.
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
])("cancelling after a reschedule: %s", (_, terms) => {
  it("cancels without a refund and keeps the paid seats off sale", () => {
    const m = moved(terms);
    const before = bookingView(m.s, m.id)!;
    expect(before.paid).toBeGreaterThan(0);
    expect(before.dateRefund).toBe(false);
    const n = decline(m);
    const v = bookingView(n, m.id)!;
    expect(v.booking.status).toBe("cancelled");
    expect(n.refunds.filter((r) => r.bookingId === m.id)).toEqual([]);
    expect(v.seatGivenUp).toBe(true);
    // Not sold a second time: the organizer already has the money for these seats.
    expect(v.booking.seatsKept).toBe(true);
    expect(v.trip.slotsLeft).toBe(before.trip.slotsLeft);
    const told = n.notifications.filter((x) => x.userId === m.organizerId && x.title === "Joiner cancelled after the date change");
    expect(told[0].body).toMatch(/no refund/i);
    expect(told[0].body).toMatch(/stay empty/i);
  });

  it("tells the traveler up front that cancelling brings no refund", () => {
    const m = moved(terms);
    const body = m.s.notifications.find((x) => x.userId === "u_ana" && x.title === "The trip dates changed")!.body;
    expect(body).not.toMatch(/full refund/i);
    expect(body).toMatch(/no refund/i);
  });

  it("can still accept the new dates", () => {
    const m = moved(terms);
    const n = respondToDateChange(m.s, { bookingId: m.id, travelerId: "u_ana", accept: true }, NOW);
    expect(n.bookings.find((b) => b.id === m.id)!.status).toBe("confirmed");
  });
});

describe("cancelling after a reschedule: inside the refund window", () => {
  it("still approves a full refund", () => {
    const m = moved({ refundable: true, refundDaysBefore: 7 });
    const v = bookingView(m.s, m.id)!;
    expect(v.dateRefund).toBe(true);
    const n = decline(m);
    expect(n.refunds.find((r) => r.bookingId === m.id)).toMatchObject({ status: "approved", amount: v.paid });
    expect(bookingView(n, m.id)!.seatGivenUp).toBe(false);
    // Refunded, so the seats go back on sale.
    expect(bookingView(n, m.id)!.trip.slotsLeft).toBe(v.trip.slotsLeft + v.booking.seats);
  });
});

// The client's rule: the window counts from the date the traveler booked, because suppliers may already be paid.
describe("the refund window stays on the old date after a move", () => {
  // Old date 2026-12-25 less 30 days has passed on NOW; the new date, 100 days later, would reopen it.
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

  it("declining gets no refund when the window had closed against the old date", () => {
    const m = movedFar(30);
    expect(bookingView(m.s, m.id)!.dateRefund).toBe(false);
    expect(answer(m, false).refunds.filter((r) => r.bookingId === m.id)).toEqual([]);
  });

  it("accepting first does not reopen the window", () => {
    const m = movedFar(30);
    const accepted = answer(m, true);
    expect(() => requestRefund(accepted, { bookingId: m.id, travelerId: "u_ana", reason: "Cannot go" }, NOW)).toThrow(/window .* closed/i);
    const released = releaseSeat(accepted, { bookingId: m.id, travelerId: "u_ana" }, NOW);
    expect(released.bookings.find((b) => b.id === m.id)!.status).toBe("cancelled");
  });

  it("a window still open on the old date refunds as before", () => {
    const m = movedFar(7);
    expect(bookingView(m.s, m.id)!.dateRefund).toBe(true);
  });

  it("with no day limit, a refund stays open until the trip actually starts", () => {
    const m = movedFar(undefined);
    const accepted = answer(m, true);
    const afterOldDate = new Date(`${plus(m.oldStart, 5)}T02:00:00Z`);
    const n = requestRefund(accepted, { bookingId: m.id, travelerId: "u_ana", reason: "Cannot go" }, afterOldDate);
    expect(n.refunds.some((r) => r.bookingId === m.id && r.status === "requested")).toBe(true);
  });
});
