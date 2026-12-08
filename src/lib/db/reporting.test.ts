import { describe, expect, it } from "vitest";
import { setOrganizerSuspended } from "./actions";
import { auditTrail, bookingsByStatus, paymentsByMonth } from "./reporting";
import { createSeed } from "./seed";

const now = new Date("2026-12-08T10:00:00+08:00");
const seed = createSeed(now);
const adminId = seed.users.find((u) => u.role === "admin")!.id;
const organizerId = seed.organizers[0].userId;

describe("audit trail", () => {
  it("lists admin actions and booking events, newest first", () => {
    const s = setOrganizerSuspended(seed, { adminId, organizerId, suspended: true, reason: "Checking." }, now);
    const rows = auditTrail(s);
    expect(rows[0]).toMatchObject({ action: "Suspended an organizer", subject: seed.organizers[0].brand });
    expect(rows.some((r) => typeof r.action !== "string" && r.action.kind === "requested")).toBe(true);
    expect([...rows].sort((a, b) => b.at.localeCompare(a.at))).toEqual(rows);
  });
});

describe("overview charts", () => {
  it("counts verified money over six months, ending this month", () => {
    const bars = paymentsByMonth(seed, now);
    expect(bars).toHaveLength(6);
    expect(bars[5].label).toMatch(/Dec/);
    const verified = seed.payments.filter((p) => p.status === "verified" && p.method !== "fund").reduce((n, p) => n + p.amount, 0);
    expect(bars.reduce((n, b) => n + b.value, 0)).toBe(verified);
  });

  it("splits one organizer's bookings by status", () => {
    const all = bookingsByStatus(seed).reduce((n, b) => n + b.value, 0);
    const own = bookingsByStatus(seed, organizerId).reduce((n, b) => n + b.value, 0);
    expect(all).toBe(seed.bookings.length);
    expect(own).toBeLessThan(all);
  });
});
