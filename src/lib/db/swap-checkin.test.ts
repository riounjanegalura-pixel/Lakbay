import { describe, expect, it } from "vitest";
import { decideSwap, requestSwap, setCheckIn } from "./actions";
import { manifest } from "./planning";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const PKG = "pk_siargao";
const pkgOf = (s: DbState) => s.packages.find((p) => p.id === PKG)!;
const anaBooking = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === PKG)!;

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
