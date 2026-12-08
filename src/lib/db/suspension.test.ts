import { describe, expect, it } from "vitest";
import { leaveSuspendedTrip, releasePayout, setOrganizerSuspended } from "./actions";
import { releaseRefusal, verifiedPaid } from "./rules";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import type { DbState } from "./types";

const now = new Date("2026-12-08T10:00:00+08:00");
const seed = createSeed(now);
const adminId = seed.users.find((u) => u.role === "admin")!.id;
const booking = seed.bookings.find((b) => b.status === "confirmed" && verifiedPaid(seed.payments, b.id) > 0 && seed.packages.find((p) => p.id === b.packageId)!.content.startDate > "2026-12-20")!;
const organizerId = seed.packages.find((p) => p.id === booking.packageId)!.organizerId;
const flip = (s: DbState, suspended: boolean) => setOrganizerSuspended(s, { adminId, organizerId, suspended, reason: "Checking complaints." }, now);

describe("a suspended organizer's travelers", () => {
  it("are told, keep their booking and can wait", () => {
    const s = flip(seed, true);
    expect(s.notifications.some((n) => n.userId === booking.travelerId && n.title === "Your organizer is suspended")).toBe(true);
    expect(bookingView(s, booking.id)!.organizerSuspended).toBe(true);
    expect(bookingView(flip(s, false), booking.id)!.organizerSuspended).toBe(false);
  });

  it("can leave with everything they paid, whatever the policy", () => {
    const strict = { ...seed, bookings: seed.bookings.map((b) => (b.id === booking.id ? { ...b, refundTerms: { refundable: false, refundPolicy: "None." } } : b)) };
    const s = leaveSuspendedTrip(flip(strict, true), { bookingId: booking.id, travelerId: booking.travelerId }, now);
    expect(s.bookings.find((b) => b.id === booking.id)!.status).toBe("cancelled");
    const refund = s.refunds.find((r) => r.bookingId === booking.id)!;
    expect(refund).toMatchObject({ amount: verifiedPaid(seed.payments, booking.id), status: "organizer_approved", mandatory: true });
  });

  it("cannot use that way out when nobody is suspended", () => {
    expect(() => leaveSuspendedTrip(seed, { bookingId: booking.id, travelerId: booking.travelerId }, now)).toThrow(/not suspended/);
  });

  it("keeps the money with Lakbay", () => {
    const s = flip(seed, true);
    expect(releaseRefusal(s, booking.id, now)).toMatch(/suspended/);
    expect(() => releasePayout(s, { adminId, bookingId: booking.id }, now)).toThrow(/suspended/);
  });
});
