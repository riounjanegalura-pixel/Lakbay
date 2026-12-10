import { describe, expect, it } from "vitest";
import { setOrganizerSuspended } from "./actions";
import { payoutRows } from "./organizer-selectors";
import { auditTrail, bookingsByStatus, lakbayMoney, paymentsByMonth, seatsByDeparture } from "./reporting";
import { minimumStatus } from "./rules";
import { createSeed } from "./seed";
import type { AuditEntry } from "./types";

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

describe("audit trail booking rows", () => {
  it("give the trip name and the booking number apart", () => {
    const b = seed.bookings[0];
    const name = seed.packages.find((p) => p.id === b.packageId)!.content.name;
    expect(auditTrail(seed).find((r) => r.ref === b.id)).toMatchObject({ subject: name });
  });
});

describe("audit trail references", () => {
  const trail = (...extra: AuditEntry[]) => auditTrail({ ...seed, audit: extra });
  const at = "2027-01-01T00:00:00.000Z";
  const entry = (action: string, subject: string, ref?: string): AuditEntry => ({ at, actorId: adminId, action, subject, ref });
  const b = seed.bookings[0];
  const pkg = seed.packages.find((p) => p.id === b.packageId)!;

  it("points booking events at their booking", () => {
    expect(auditTrail(seed).find((r) => r.ref === b.id)).toMatchObject({ record: "booking", subject: pkg.content.name });
  });
  it("reads the booking behind a payout release and names its trip", () => {
    expect(trail(entry("Released a payout", `Booking ${b.id}`))[0]).toMatchObject({ record: "booking", ref: b.id, subject: pkg.content.name });
  });
  it("reads a report's number and names its trip", () => {
    const report = { id: "rp_1", packageId: pkg.id, bookingId: null, reporterId: b.travelerId, reason: "x", status: "resolved" as const, createdAt: at };
    const row = auditTrail({ ...seed, reports: [report], audit: [entry("Resolved a report", "Report rp_1")] })[0];
    expect(row).toMatchObject({ record: "report", ref: "rp_1", subject: pkg.content.name });
  });
  it("finds the organizer and the listing behind older entries by name", () => {
    expect(trail(entry("Verified an organizer", seed.organizers[0].brand))[0]).toMatchObject({ record: "organizer", ref: organizerId });
    expect(trail(entry("Approved a listing", pkg.content.name))[0]).toMatchObject({ record: "listing", ref: pkg.id });
  });
  it("does not guess between two listings with one name", () => {
    const twin = { ...pkg, id: "pkg_twin" };
    const s = { ...seed, packages: [...seed.packages, twin], audit: [entry("Removed a trip", pkg.content.name)] };
    expect(auditTrail(s)[0].ref).toBeUndefined();
    expect(auditTrail({ ...s, audit: [entry("Removed a trip", pkg.content.name, "pkg_twin")] })[0].ref).toBe("pkg_twin");
  });
  it("keeps the record id on new admin actions", () => {
    const s = setOrganizerSuspended(seed, { adminId, organizerId, suspended: true, reason: "Checking." }, now);
    expect(s.audit!.at(-1)!.ref).toBe(organizerId);
  });
});

describe("seats by departure", () => {
  it("lists only that organizer's upcoming published trips, soonest first", () => {
    const rows = seatsByDeparture(seed, organizerId, now);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r.startDate)).toEqual(rows.map((r) => r.startDate).sort());
    for (const r of rows) {
      const pkg = seed.packages.find((p) => p.id === r.id)!;
      expect(pkg.organizerId).toBe(organizerId);
      expect(pkg.status).toBe("published");
      expect(r.taken).toBe(minimumStatus(pkg, seed.bookings, seed.payments).taken);
    }
  });
});

describe("Lakbay's money", () => {
  it("counts what is held and ready, and only this Manila month's releases", () => {
    const old = structuredClone(seed);
    old.bookings[0].release = { at: "2026-11-30T23:00:00+08:00", amount: 900, cut: 100 };
    const { held } = payoutRows(old, now);
    expect(lakbayMoney(old, now)).toEqual({
      held: held.reduce((n, h) => n + h.amount, 0),
      heldBookings: held.length,
      ready: held.filter((h) => !h.refusal).length,
      releasedThisMonth: 0,
      feeThisMonth: 0,
    });
  });
});
