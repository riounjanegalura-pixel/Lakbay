import { describe, expect, it } from "vitest";
import { requestBooking } from "./actions";
import { liveBookingOnTrip } from "./rules";
import { createSeed } from "./seed";

const REFUSAL = "You already have a booking on this trip. To add people, cancel it and book again.";

describe("booking the same trip twice", () => {
  const s = createSeed();
  const down = s.bookings.find((b) => b.status === "confirmed" && b.plan === "down_plus_balance");

  const again = (state: typeof s, travelerId: string, packageId: string) =>
    requestBooking(state, {
      packageId,
      travelerId,
      travelerNames: ["Ben Lim"],
      travelerBirthdates: ["1995-04-12"],
      plan: "full",
      useCredit: false,
    });

  it("has a confirmed down-payment booking to test with", () => {
    expect(down).toBeDefined();
  });

  it("refuses a second booking by the same traveler on the same trip", () => {
    expect(() => again(s, down!.travelerId, down!.packageId)).toThrow(REFUSAL);
  });

  it("counts the confirmed booking as the traveler's live booking on that trip", () => {
    expect(liveBookingOnTrip(s.bookings, down!.travelerId, down!.packageId)?.id).toBe(down!.id);
  });

  it("lets the same traveler book once the first booking is cancelled", () => {
    const cancelled = { ...s, bookings: s.bookings.map((b) => (b.id === down!.id ? { ...b, status: "cancelled" as const } : b)) };
    expect(liveBookingOnTrip(cancelled.bookings, down!.travelerId, down!.packageId)).toBeUndefined();
  });
});
