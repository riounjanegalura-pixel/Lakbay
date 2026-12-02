import { describe, expect, it } from "vitest";
import { addWalkInBooking, cancelWalkInBooking, decideSwap, recordWalkInPayment, requestSwap, rescheduleDeparture, setCheckIn } from "./actions";
import { organizerRefunds } from "./organizer-selectors";
import { manifest, moneySummary } from "./planning";
import { slotsLeft } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const PKG = "pk_siargao";
const pkgOf = (s: DbState) => s.packages.find((p) => p.id === PKG)!;
const left = (s: DbState) => slotsLeft(pkgOf(s), s.bookings);
const anaBooking = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === PKG)!;

function walkIn(amountPaid: number, s = createSeed()) {
  const organizerId = pkgOf(s).organizerId;
  const r = addWalkInBooking(s, { packageId: PKG, organizerId, travelerNames: ["Pia Santos"], travelerBirthdates: [""], phone: "0917 222 3333", amountPaid });
  return { s: r.state, id: r.bookingId, organizerId, before: s };
}

describe("walk-in bookings", () => {
  it("takes a slot, counts the cash and appears on the passenger list", () => {
    const w = walkIn(3000);
    expect(left(w.s)).toBe(left(w.before) - 1);
    const row = manifest(w.s, PKG).rows.find((r) => r.name === "Pia Santos")!;
    expect(row).toMatchObject({ walkIn: true, phone: "0917 222 3333", age: null });
    expect(row.balance).toBe(pkgOf(w.s).content.pricePerSeat - 3000);
    expect(moneySummary(w.s, w.organizerId).collected).toBe(moneySummary(w.before, w.organizerId).collected + 3000);
    expect(w.s.notifications.some((n) => n.userId.startsWith("walkin:"))).toBe(false);
  });

  it("records later payments up to the balance", () => {
    const w = walkIn(0);
    const price = pkgOf(w.s).content.pricePerSeat;
    const paid = recordWalkInPayment(w.s, { bookingId: w.id, organizerId: w.organizerId, amount: price });
    expect(bookingView(paid, w.id)!.booking.paymentStatus).toBe("fully_paid");
    expect(() => recordWalkInPayment(paid, { bookingId: w.id, organizerId: w.organizerId, amount: 1 })).toThrow(/from 1 to 0/);
  });

  it("refuses more seats than are left, and other organizers", () => {
    const s = createSeed();
    const base = { packageId: "pk_moalboal", travelerNames: ["Pia Santos"], travelerBirthdates: [""], phone: "0917 222 3333", amountPaid: 0 };
    const owner = s.packages.find((p) => p.id === "pk_moalboal")!.organizerId;
    expect(() => addWalkInBooking(s, { ...base, organizerId: owner })).toThrow("full");
    expect(() => addWalkInBooking(s, { ...base, packageId: PKG, organizerId: "u_ana" })).toThrow();
  });

  it("returns the money as a refund, or keeps it and keeps the seat off sale", () => {
    const w = walkIn(3000);
    const input = { bookingId: w.id, organizerId: w.organizerId, reason: "Cannot go" };
    const back = cancelWalkInBooking(w.s, { ...input, refund: true });
    expect(left(back)).toBe(left(w.before));
    expect(organizerRefunds(back, w.organizerId).open[0]).toMatchObject({ refund: { amount: 3000, status: "approved" }, traveler: { name: "Pia Santos" } });
    const kept = cancelWalkInBooking(w.s, { ...input, refund: false });
    expect(left(kept)).toBe(left(w.s));
  });

  it("follows a reschedule without waiting for an answer, and the organizer is told to call", () => {
    const w = walkIn(3000);
    const c = pkgOf(w.s).content;
    const plus = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() + 10 * 86_400_000).toISOString().slice(0, 10);
    const moved = rescheduleDeparture(w.s, { packageId: PKG, organizerId: w.organizerId, startDate: plus(c.startDate), endDate: plus(c.endDate), reason: "Typhoon" });
    const b = moved.bookings.find((x) => x.id === w.id)!;
    expect(b.dateChange).toBeUndefined();
    expect(b.balanceDueDate).toBe(pkgOf(moved).content.balanceDueDate);
    expect(moved.notifications.some((n) => n.title === "Tell your walk-in joiner")).toBe(true);
  });
});

describe("joiner change", () => {
  const ask = (s: DbState, over: Partial<Parameters<typeof requestSwap>[1]> = {}) =>
    requestSwap(s, { bookingId: anaBooking(s).id, travelerId: "u_ana", index: 1, name: "Leo Tan", birthdate: "1999-02-03", ...over });

  it("changes the name only once the organizer approves, and resets that seat's check-in", () => {
    let s = createSeed();
    const organizerId = pkgOf(s).organizerId;
    const bookingId = anaBooking(s).id;
    s = setCheckIn(s, { bookingId, organizerId, index: 1, present: true });
    const paid = bookingView(s, bookingId)!.paid;
    s = ask(s);
    expect(anaBooking(s).travelerNames[1]).toBe("Mark Reyes");
    s = decideSwap(s, { bookingId, organizerId, approve: true });
    expect(anaBooking(s).travelerNames).toEqual(["Ana Reyes", "Leo Tan"]);
    expect(anaBooking(s).travelerBirthdates?.[1]).toBe("1999-02-03");
    expect(anaBooking(s).checkedIn).toEqual([]);
    expect(anaBooking(s).swap).toBeUndefined();
    expect(bookingView(s, bookingId)!.paid).toBe(paid);
  });

  it("leaves the names alone when declined", () => {
    let s = ask(createSeed());
    s = decideSwap(s, { bookingId: anaBooking(s).id, organizerId: pkgOf(s).organizerId, approve: false });
    expect(anaBooking(s).travelerNames[1]).toBe("Mark Reyes");
    expect(anaBooking(s).swap).toBeUndefined();
  });

  it("allows one waiting change, from the booker only", () => {
    const s = createSeed();
    expect(() => ask(ask(s))).toThrow("already waiting");
    expect(() => ask(s, { travelerId: "u_ben" })).toThrow("not your booking");
    expect(() => ask(s, { name: "mark reyes" })).toThrow("same person");
  });
});

describe("check-in", () => {
  it("shows on the passenger list and is only for the trip's organizer", () => {
    const s = createSeed();
    const bookingId = anaBooking(s).id;
    const n = setCheckIn(s, { bookingId, organizerId: pkgOf(s).organizerId, index: 0, present: true });
    expect(manifest(n, PKG).rows.filter((r) => r.present).map((r) => r.name)).toEqual(["Ana Reyes"]);
    expect(() => setCheckIn(s, { bookingId, organizerId: "u_ana", index: 0, present: true })).toThrow();
  });
});
