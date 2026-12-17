import { describe, expect, it } from "vitest";
import { PHONE_ERROR, requestBooking } from "./actions";
import { gcashNumber } from "./rules";
import { createSeed } from "./seed";

describe("one phone format", () => {
  it("reads every way of writing the same mobile number as 09171234567", () => {
    for (const n of ["0917 123 4567", "09171234567", "9171234567", "917 123 4567", "+63 917 123 4567", "+639171234567", "63 917-123-4567"]) {
      expect(gcashNumber(n), n).toBe("09171234567");
    }
  });

  it("refuses landlines, wrong lengths and letters", () => {
    for (const n of ["02 8123 4567", "(02) 812-3456", "1234567", "8171234567", "9171234", "91712345678", "+63 917 123 45", "0917abc4567", ""]) {
      expect(gcashNumber(n), n).toBeNull();
    }
  });

  it("still passes numbers saved in the older 09XX XXX XXXX form", () => {
    expect(gcashNumber("0917 000 0001")).toBe("09170000001");
    expect(gcashNumber("0917 555 0142")).toBe("09175550142");
  });

  it("tells the traveler the format to use", () => {
    expect(PHONE_ERROR).toBe("Enter a mobile number like +63 917 123 4567.");
  });
});

describe("emergency contact phone on a booking", () => {
  const s = createSeed();
  const input = { packageId: "pk_siargao", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" as const };
  const book = (phone: string) => requestBooking(s, { ...input, emergencyContact: { name: "Lita Lim", phone } });

  it("refuses a short number or a landline", () => {
    expect(() => book("1234567")).toThrow(PHONE_ERROR);
    expect(() => book("02 8123 4567")).toThrow(PHONE_ERROR);
  });

  it("accepts a +63 number and the other forms", () => {
    for (const p of ["+63 917 123 4567", "0917 123 4567", "9171234567"]) expect(() => book(p), p).not.toThrow();
  });
});
