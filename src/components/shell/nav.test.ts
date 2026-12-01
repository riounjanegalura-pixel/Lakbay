import { describe, expect, it } from "vitest";
import { NAV, PUBLIC_NAV, isActive } from "./nav";

const item = (role: keyof typeof NAV, href: string) => {
  const found = NAV[role].find((i) => i.href === href);
  if (!found) throw new Error(`no ${href} in ${role} nav`);
  return found;
};

describe("isActive (current nav place)", () => {
  it("keeps a parent current on its child routes", () => {
    expect(isActive(item("traveler", "/trips"), "/trips/p_sagada")).toBe(true);
    expect(isActive(item("traveler", "/bookings"), "/bookings/b_1/pay")).toBe(true);
    expect(isActive(item("organizer", "/organizer/departures"), "/organizer/departures/d_1")).toBe(true);
    expect(isActive(item("organizer", "/organizer/packages"), "/organizer/packages/new")).toBe(true);
  });

  it("does not match a sibling that only shares a prefix", () => {
    expect(isActive(item("traveler", "/trips"), "/tripsx")).toBe(false);
  });

  it("matches overview pages exactly, so they are not current everywhere", () => {
    expect(isActive(item("organizer", "/organizer"), "/organizer")).toBe(true);
    expect(isActive(item("organizer", "/organizer"), "/organizer/requests")).toBe(false);
    expect(isActive(item("admin", "/admin"), "/admin/reports")).toBe(false);
  });

  it("never marks the How it works anchor as the current page", () => {
    const how = PUBLIC_NAV.find((i) => i.href === "/#how");
    expect(how).toBeDefined();
    expect(isActive(how!, "/")).toBe(false);
  });
});
