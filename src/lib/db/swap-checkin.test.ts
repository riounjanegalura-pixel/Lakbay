import { describe, expect, it } from "vitest";
import { cancelForCredit, cancelDeparture, decideSwap, reconcile, requestSwap, setCheckIn } from "./actions";
import { manifest } from "./planning";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const PKG = "pk_siargao";
const pkgOf = (s: DbState) => s.packages.find((p) => p.id === PKG)!;
const anaBooking = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === PKG)!;

const ID = { name: "leo-id.jpg", data: "data:image/jpeg;base64,/9j/4AAQSkZJRg==" };

const ask = (s: DbState, over: Partial<Parameters<typeof requestSwap>[1]> = {}) =>
  requestSwap(s, { bookingId: anaBooking(s).id, travelerId: "u_ana", index: 1, name: "Leo Tan", birthdate: "1999-02-03", idFile: ID, ...over });

describe("joiner change", () => {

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

  describe("the new joiner's ID", () => {
    it("is required", () => {
      expect(() => ask(createSeed(), { idFile: undefined })).toThrow("Upload the new joiner's ID.");
      expect(() => ask(createSeed(), { idFile: { name: "", data: ID.data } })).toThrow("Upload the new joiner's ID.");
      expect(() => ask(createSeed(), { idFile: { name: "id.jpg", data: "" } })).toThrow("Upload the new joiner's ID.");
    });

    it("must be a photo or a PDF of a sane size", () => {
      const bad = (data: string) => () => ask(createSeed(), { idFile: { name: "id", data } });
      expect(bad("data:text/html;base64,PGI+")).toThrow(/photo|PDF/);
      expect(bad("https://example.com/id.jpg")).toThrow(/photo|PDF/);
      expect(bad(`data:image/jpeg;base64,${"A".repeat(500_000)}`)).toThrow(/too large/);
      expect(() => ask(createSeed(), { idFile: { name: "id.pdf", data: "data:application/pdf;base64,JVBERi0=" } })).not.toThrow();
    });

    it("is kept on the request and gone once the organizer decides", () => {
      for (const approve of [true, false]) {
        let s = ask(createSeed());
        expect(anaBooking(s).swap?.idFile).toEqual(ID);
        s = decideSwap(s, { bookingId: anaBooking(s).id, organizerId: pkgOf(s).organizerId, approve });
        expect(JSON.stringify(s)).not.toContain(ID.data);
        expect(anaBooking(s).swap).toBeUndefined();
        expect(anaBooking(s).timeline.at(-1)?.note).toBe("Mark Reyes to Leo Tan");
      }
    });

    it("lets an older request without an ID still be approved", () => {
      let s = ask(createSeed());
      delete anaBooking(s).swap!.idFile;
      s = decideSwap(s, { bookingId: anaBooking(s).id, organizerId: pkgOf(s).organizerId, approve: true });
      expect(anaBooking(s).travelerNames[1]).toBe("Leo Tan");
    });

    it("is dropped when the booking is cancelled, the trip is cancelled or the booking is no longer confirmed", () => {
      const gone = (s: DbState) => expect(JSON.stringify(anaBooking(s))).not.toContain(ID.data);
      const a = cancelForCredit(ask(createSeed()), { bookingId: anaBooking(createSeed()).id, travelerId: "u_ana" });
      expect(anaBooking(a).status).toBe("cancelled");
      gone(a);
      const org = pkgOf(createSeed()).organizerId;
      const t = cancelDeparture(ask(createSeed()), { packageId: PKG, organizerId: org, reason: "Typhoon" });
      expect(anaBooking(t).status).toBe("cancelled");
      gone(t);
      // Safety net: a stray request on a booking that is not confirmed loses its ID on the next reconcile.
      const stray = ask(createSeed());
      anaBooking(stray).status = "expired";
      const r = reconcile(stray);
      expect(anaBooking(r).swap).toBeUndefined();
      gone(r);
    });
  });
});
