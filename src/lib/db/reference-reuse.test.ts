import { describe, expect, it } from "vitest";
import { approveBooking, rejectReceipt, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { createSeed } from "./seed";
import type { DbState, PaymentMethod } from "./types";

const NOW = new Date("2026-07-24T10:00:00+08:00");
const PKG = "pk_pulag";

/** Two travelers, each with an approved booking on the same trip. */
function setup() {
  const seed = createSeed(NOW);
  const org = seed.packages.find((p) => p.id === PKG)!.organizerId;
  const admin = seed.users.find((u) => u.role === "admin")!.id;
  let s: DbState = { ...seed, bookings: seed.bookings.filter((b) => b.travelerId !== "u_ben" && b.travelerId !== "u_ana") };
  const book = (travelerId: string, name: string) => {
    const r = requestBooking(s, { packageId: PKG, travelerId, travelerNames: [name], travelerBirthdates: ["1995-04-12"], plan: "down_plus_balance" }, NOW);
    s = approveBooking(r.state, { bookingId: r.bookingId, organizerId: org }, NOW);
    return { id: r.bookingId, travelerId };
  };
  const ben = book("u_ben", "Ben Lim");
  const ana = book("u_ana", "Ana Cruz");
  return { s, ben, ana, admin };
}
type Who = { id: string; travelerId: string };
const send = (s: DbState, who: Who, referenceNumber: string, method: PaymentMethod = "gcash") =>
  submitReceipt(s, { bookingId: who.id, travelerId: who.travelerId, method, referenceNumber, receiptName: "r.png", receiptData: null }, NOW);
const REUSED = /already on another payment/i;

describe("a payment reference number is used once", () => {
  it("is refused on another booking while waiting for review", () => {
    const x = setup();
    expect(() => send(send(x.s, x.ben, "GC-1234 AB"), x.ana, "GC-1234 AB")).toThrow(REUSED);
  });

  it("ignores case, spaces, dashes and the method", () => {
    const x = setup();
    const s = send(x.s, x.ben, "GC-1234 AB");
    expect(() => send(s, x.ana, "gc1234ab")).toThrow(REUSED);
    expect(() => send(s, x.ana, " g c 12-34-ab ", "bank")).toThrow(REUSED);
  });

  it("ignores punctuation, invisible characters and full-width forms", () => {
    const x = setup();
    const s = send(x.s, x.ben, "GC1234");
    const variants = ["GC1234.", "GC.1234", "GC/1234", "GC_1234", "#GC1234", "GC\u200B1234", "GC\u00AD1234", "\uFF27\uFF23\uFF11\uFF12\uFF13\uFF14", "GC\u22121234"];
    for (const ref of variants) expect(() => send(s, x.ana, ref), JSON.stringify(ref)).toThrow(REUSED);
  });

  it("is refused once verified, also for the same booking", () => {
    const x = setup();
    const sent = send(x.s, x.ben, "GC-777");
    const s = verifyReceipt(sent, { paymentId: sent.payments.at(-1)!.id, adminId: x.admin, amountReceived: 700 }, NOW);
    expect(() => send(s, x.ana, "GC-777")).toThrow(REUSED);
    expect(() => send(s, x.ben, "gc 777")).toThrow(REUSED);
  });

  it("can be sent again after a rejection", () => {
    const x = setup();
    const sent = send(x.s, x.ben, "GC-555");
    const s = rejectReceipt(sent, { paymentId: sent.payments.at(-1)!.id, adminId: x.admin, reason: "Blurry" }, NOW);
    expect(send(s, x.ben, "GC-555").payments.at(-1)!.status).toBe("submitted");
    expect(send(s, x.ana, "GC-555").payments.at(-1)!.status).toBe("submitted");
  });

  it("with no letters or digits is refused as missing", () => {
    const x = setup();
    for (const ref of ["---", " - - ", "#/."]) expect(() => send(x.s, x.ben, ref)).toThrow("Enter the reference number on your receipt.");
  });

  it("ignores invisible Hangul fillers, so they cannot make a used number look new", () => {
    const x = setup();
    const s = send(x.s, x.ben, "GC1234");
    for (const filler of ["ㅤ", "ᅟ", "ᅠ", "ﾠ"]) {
      expect(() => send(s, x.ana, `GC${filler}1234`), JSON.stringify(filler)).toThrow(REUSED);
      expect(() => send(x.s, x.ana, filler.repeat(3)), JSON.stringify(filler)).toThrow("Enter the reference number on your receipt.");
    }
  });

  it("refuses letters and digits outside A to Z and 0 to 9, such as Cyrillic look-alikes", () => {
    const x = setup();
    const s = send(x.s, x.ben, "GC1234");
    // Cyrillic С and А look like the Latin letters; Arabic-Indic digits; Greek omicron.
    // Dotless ı and ß would become I and SS once upper-cased.
    for (const ref of ["GС1234", "GC12А3", "GC١٢", "GΟ1234", "gcı234", "GCß1234"])
      expect(() => send(s, x.ana, ref), JSON.stringify(ref)).toThrow(/only the letters A to Z and the digits 0 to 9/);
  });
});
