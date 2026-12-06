import { describe, expect, it } from "vitest";
import { requestBooking } from "./actions";
import { createSeed } from "./seed";
import { lastRefundGcash } from "./selectors";

function request(refundGcash?: string) {
  const s = createSeed();
  const traveler = s.users.find((u) => u.email === "ben@example.test")!;
  const pkg = s.packages.find((p) => p.status === "published" && !s.bookings.some((b) => b.packageId === p.id))!;
  const r = requestBooking(s, {
    packageId: pkg.id,
    travelerId: traveler.id,
    travelerNames: ["Ben Lim"],
    travelerBirthdates: ["1995-04-12"],
    plan: "full",
    refundGcash,
  });
  return r.state.bookings.find((b) => b.id === r.bookingId)!;
}

describe("refund GCash number", () => {
  it("is saved on the booking in 09 form", () => {
    expect(request("0917 123 4567").refundGcash).toBe("09171234567");
    expect(request("+63 917-123-4567").refundGcash).toBe("09171234567");
  });
  it("is refused when it is not a mobile number", () => {
    expect(() => request("12345")).toThrow(/GCash/);
    expect(() => request("0917abc4567")).toThrow(/GCash/);
  });
  it("is left out when not given", () => {
    expect(request().refundGcash).toBeUndefined();
  });
});

describe("last refund GCash number", () => {
  it("is the one from the newest booking that has one", () => {
    const s = createSeed();
    const base = s.bookings[0];
    const add = (id: string, createdAt: string, refundGcash?: string) =>
      s.bookings.push({ ...structuredClone(base), id, travelerId: "u_new", createdAt, refundGcash });
    expect(lastRefundGcash(s, "u_new")).toBeUndefined();
    add("bk_b", "2026-02-01T00:00:00.000Z", "09170000002");
    add("bk_a", "2026-01-01T00:00:00.000Z", "09170000001");
    add("bk_c", "2026-03-01T00:00:00.000Z");
    expect(lastRefundGcash(s, "u_new")).toBe("09170000002");
  });
});
