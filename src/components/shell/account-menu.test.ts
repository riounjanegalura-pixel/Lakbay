import { describe, expect, it } from "vitest";
import type { Organizer } from "@/lib/db/repo";
import { NAV } from "./nav";
import { accountLabel, accountLine, accountMenuItems, isVerifiedOrganizer, needsNotificationsRow } from "./account-menu-model";

const org = (verification: Organizer["verification"]): Pick<Organizer, "brand" | "verification"> => ({
  brand: "Tabing Dagat Trips",
  verification,
});

describe("accountLine (second line under the name)", () => {
  it("is the business name for an organizer", () => {
    expect(accountLine("organizer", org("verified"))).toBe("Tabing Dagat Trips");
  });

  it("falls back to the role word when an organizer has no business name yet", () => {
    expect(accountLine("organizer", null)).toBe("Organizer");
    expect(accountLine("organizer", { brand: "  ", verification: "unverified" })).toBe("Organizer");
  });

  it("is the role word for travelers and admins", () => {
    expect(accountLine("traveler", null)).toBe("Traveler");
    expect(accountLine("admin", null)).toBe("Admin");
  });
});

describe("isVerifiedOrganizer", () => {
  it("is true only for a verified organizer", () => {
    expect(isVerifiedOrganizer("organizer", org("verified"))).toBe(true);
  });

  it("is false for pending, unverified, rejected and missing organizers", () => {
    expect(isVerifiedOrganizer("organizer", org("pending"))).toBe(false);
    expect(isVerifiedOrganizer("organizer", org("unverified"))).toBe(false);
    expect(isVerifiedOrganizer("organizer", org("rejected"))).toBe(false);
    expect(isVerifiedOrganizer("organizer", null)).toBe(false);
  });

  it("is false for other roles even with an organizer record", () => {
    expect(isVerifiedOrganizer("traveler", org("verified"))).toBe(false);
    expect(isVerifiedOrganizer("admin", org("verified"))).toBe(false);
  });
});

describe("accountMenuItems", () => {
  it("gives organizers Profile, Business settings, Help in that order", () => {
    expect(accountMenuItems("organizer").map((i) => [i.label, i.href])).toEqual([
      ["Profile", "/profile"],
      ["Business settings", "/organizer/settings"],
      ["Help", "/help"],
    ]);
  });

  it("uses the same words as the organizer's nav (phone More sheet)", () => {
    const fromNav = NAV.organizer.find((i) => i.href === "/organizer/settings");
    const fromMenu = accountMenuItems("organizer").find((i) => i.href === "/organizer/settings");
    expect(fromNav?.label).toBe("Business settings");
    expect(fromMenu?.label).toBe(fromNav?.label);
  });

  it("leaves Business settings out for travelers and admins", () => {
    for (const role of ["traveler", "admin"] as const) {
      expect(accountMenuItems(role).map((i) => i.href)).toEqual(["/profile", "/help"]);
    }
  });
});

describe("accountLabel (accessible name of the account button)", () => {
  it("names the person, the second line and Verified when true", () => {
    expect(accountLabel("Marco Villanueva", "organizer", org("verified"))).toBe(
      "Account menu for Marco Villanueva, Tabing Dagat Trips, Verified organizer",
    );
  });

  it("never says Verified for a pending organizer", () => {
    expect(accountLabel("Rico Aquino", "organizer", { brand: "Bagong Biyahe", verification: "pending" })).toBe(
      "Account menu for Rico Aquino, Bagong Biyahe",
    );
  });

  it("uses the role word for travelers", () => {
    expect(accountLabel("Ana Reyes", "traveler", null)).toBe("Account menu for Ana Reyes, Traveler");
  });
});

describe("needsNotificationsRow (sidebar Notifications row)", () => {
  it("is true for roles whose nav has no Notifications place", () => {
    expect(needsNotificationsRow(NAV.organizer)).toBe(true);
    expect(needsNotificationsRow(NAV.admin)).toBe(true);
  });

  it("is false for travelers, who already have Notifications in their nav", () => {
    expect(needsNotificationsRow(NAV.traveler)).toBe(false);
  });
});
