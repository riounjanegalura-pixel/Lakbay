import { describe, expect, it } from "vitest";
import { JOURNEY_STEPS } from "@/components/bookings/booking-progress";
import { BOOKING_STEPS } from "./booking-steps";

describe("How booking works on the landing page", () => {
  it("uses the same step names, in the same order, as the booking progress indicator", () => {
    expect(BOOKING_STEPS.map((s) => s.title)).toEqual(JOURNEY_STEPS.map((s) => s.long));
  });

  it("no longer tells joiners to pay the organizer directly", () => {
    const text = BOOKING_STEPS.map((s) => s.body).join(" ");
    expect(text).not.toMatch(/straight to the organizer|never takes your money|pay the organizer/i);
    expect(text).toMatch(/to Lakbay/);
  });
});
