import { describe, expect, it } from "vitest";
import { accountMenuItems } from "./account-menu-model";
import { NAV, PUBLIC_NAV, isActive, splitForTabs } from "./nav";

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

describe("every place is reachable on a phone and on a desktop", () => {
  for (const role of ["traveler", "organizer", "admin"] as const) {
    it(`${role}: phone tabs, More and the profile block cover the whole nav`, () => {
      const { tabs, more } = splitForTabs(NAV[role]);
      const phone = new Set([...tabs, ...more].map((i) => i.href).concat("/profile"));
      expect(NAV[role].map((i) => i.href).filter((h) => !phone.has(h))).toEqual([]);
    });

    it(`${role}: the sidebar and the account menu cover the whole nav`, () => {
      const desktop = new Set([...NAV[role].filter((i) => !i.accountMenu), ...accountMenuItems(role)].map((i) => i.href));
      expect(NAV[role].map((i) => i.href).filter((h) => !desktop.has(h))).toEqual([]);
    });
  }
});

describe("isActive for pages that live under Trips", () => {
  const trips = item("traveler", "/trips");
  it.each(["/saved", "/compare", "/organizers/u_org1", "/trips/pk_1"])("highlights Trips on %s", (path) => {
    expect(isActive(trips, path)).toBe(true);
  });
  it.each(["/bookings", "/help", "/savedsearch"])("leaves Trips alone on %s", (path) => {
    expect(isActive(trips, path)).toBe(false);
  });
});
