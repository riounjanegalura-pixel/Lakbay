import { describe, expect, it } from "vitest";
import { requestBooking, setTravelerSuspended } from "./actions";
import { createSeed } from "./seed";
import { RuleError } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const ADMIN = "u_admin";

const book = (s: ReturnType<typeof createSeed>, travelerId: string, packageId: string) =>
  requestBooking(s, { packageId, travelerId, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", useCredit: false }, NOW);

describe("suspending a traveler", () => {
  const s0 = createSeed(NOW);
  const open = s0.packages.find((p) => p.status === "published" && !s0.bookings.some((b) => b.travelerId === "u_ben" && b.packageId === p.id && ["awaiting_payment", "confirmed", "completed"].includes(b.status)))!;

  it("only an admin can do it, and only to a traveler, with a reason", () => {
    expect(() => setTravelerSuspended(s0, { adminId: "u_org1", travelerId: "u_ben", suspended: true, reason: "x" }, NOW)).toThrow(RuleError);
    expect(() => setTravelerSuspended(s0, { adminId: ADMIN, travelerId: "u_org1", suspended: true, reason: "x" }, NOW)).toThrow(RuleError);
    expect(() => setTravelerSuspended(s0, { adminId: ADMIN, travelerId: "u_ben", suspended: true, reason: "  " }, NOW)).toThrow(RuleError);
  });

  it("stops new bookings, tells the traveler, and is written to the audit log", () => {
    const s = setTravelerSuspended(s0, { adminId: ADMIN, travelerId: "u_ben", suspended: true, reason: "Fake payments." }, NOW);
    expect(s.users.find((u) => u.id === "u_ben")?.suspended?.reason).toBe("Fake payments.");
    expect(() => book(s, "u_ben", open.id)).toThrow(/suspended/);
    expect(s.notifications.some((n) => n.userId === "u_ben" && n.title === "Your account is suspended")).toBe(true);
    expect(s.audit?.at(-1)?.action).toBe("Suspended a traveler");
  });

  it("can't suspend twice, and lifting lets the traveler book again", () => {
    const s = setTravelerSuspended(s0, { adminId: ADMIN, travelerId: "u_ben", suspended: true, reason: "Fake payments." }, NOW);
    expect(() => setTravelerSuspended(s, { adminId: ADMIN, travelerId: "u_ben", suspended: true, reason: "again" }, NOW)).toThrow(/already/);
    const back = setTravelerSuspended(s, { adminId: ADMIN, travelerId: "u_ben", suspended: false, reason: "Cleared." }, NOW);
    expect(back.users.find((u) => u.id === "u_ben")?.suspended).toBeUndefined();
    expect(() => book(back, "u_ben", open.id)).not.toThrow();
  });

  it("leaves bookings the traveler already made alone", () => {
    const ana = s0.bookings.filter((b) => b.travelerId === "u_ana");
    const s = setTravelerSuspended(s0, { adminId: ADMIN, travelerId: "u_ana", suspended: true, reason: "Fake payments." }, NOW);
    expect(s.bookings.filter((b) => b.travelerId === "u_ana").map((b) => b.status)).toEqual(ana.map((b) => b.status));
  });
});
