import { describe, expect, it } from "vitest";
import { usersForAdmin } from "@/lib/db/repo";
import { createSeed } from "@/lib/db/seed";
import { filterUsers, hasRecords, sortUsers } from "./users-view";

const rows = usersForAdmin(createSeed(new Date("2026-12-01T02:00:00Z")));
const names = (r: typeof rows) => r.map((x) => x.user.name);

describe("filterUsers", () => {
  it("filters by role", () => {
    const admins = filterUsers(rows, "admin", "");
    expect(admins.length).toBeGreaterThan(0);
    expect(admins.every((r) => r.user.role === "admin")).toBe(true);
  });
  it("searches name, email and business name, ignoring case", () => {
    const org = rows.find((r) => r.organizer)!;
    for (const q of [org.user.name.toUpperCase(), org.user.email, org.organizer!.brand])
      expect(names(filterUsers(rows, "all", q))).toContain(org.user.name);
    expect(filterUsers(rows, "all", "nobody at all")).toEqual([]);
  });
});

describe("sortUsers", () => {
  it("defaults to travelers, organizers, admins, each by name", () => {
    const roles = sortUsers(rows, null).map((r) => r.user.role);
    expect(roles).toEqual([...roles].sort((a, b) => ["traveler", "organizer", "admin"].indexOf(a) - ["traveler", "organizer", "admin"].indexOf(b)));
  });
  it("sorts by name and by counts, both directions", () => {
    const az = [...names(rows)].sort((a, b) => a.localeCompare(b));
    expect(names(sortUsers(rows, { key: "name", dir: "ascending" }))).toEqual(az);
    expect(names(sortUsers(rows, { key: "name", dir: "descending" }))).toEqual([...az].reverse());
    const counts = sortUsers(rows, { key: "bookings", dir: "descending" }).map((r) => r.bookings);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    const packages = sortUsers(rows, { key: "packages", dir: "ascending" }).map((r) => r.packages);
    expect(packages).toEqual([...packages].sort((a, b) => a - b));
  });
});

describe("hasRecords", () => {
  it("is true only for a traveler with bookings or an organizer with packages", () => {
    const r = (role: "traveler" | "organizer" | "admin", bookings: number, packages: number) =>
      ({ user: { id: "x", name: "X", email: "", phone: "", role }, organizer: null, bookings, packages });
    expect(hasRecords(r("traveler", 1, 0))).toBe(true);
    expect(hasRecords(r("organizer", 0, 1))).toBe(true);
    expect(hasRecords(r("traveler", 0, 0))).toBe(false);
    expect(hasRecords(r("organizer", 1, 0))).toBe(false);
    expect(hasRecords(r("admin", 1, 1))).toBe(false);
  });
});
