import { describe, expect, it } from "vitest";
import type { Organizer } from "@/lib/db/repo";
import { NAV } from "./nav";
import type { Credit } from "@/lib/db/types";
import { creditExpiry, creditLine, accountLabel, accountLine, accountMenuItems, isVerifiedOrganizer } from "./account-menu-model";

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

describe("creditLine (Lakbay credit in the sidebar and More sheet)", () => {
  it("shows the balance for a traveler with credit", () => {
    expect(creditLine("traveler", 1500)).toBe("Lakbay credit ₱1,500");
  });
  it("hides at zero, for negative or odd balances", () => {
    expect(creditLine("traveler", 0)).toBeNull();
    expect(creditLine("traveler", -5)).toBeNull();
    expect(creditLine("traveler", Number.NaN)).toBeNull();
  });
  it("hides for organizers and admins", () => {
    expect(creditLine("organizer", 1500)).toBeNull();
    expect(creditLine("admin", 1500)).toBeNull();
  });
});

describe("creditExpiry (soonest day a spendable credit runs out)", () => {
  const now = new Date("2026-12-17T04:00:00Z");
  const lot = (id: string, expiresOn: string, amount = 500, travelerId = "t1"): Credit => ({
    id,
    travelerId,
    total: amount,
    amount,
    issuedAt: "2026-06-01T00:00:00Z",
    expiresOn,
    sourceBookingId: "b1",
  });
  it("is the soonest expiry among spendable credits", () => {
    expect(creditExpiry([lot("a", "2027-12-17"), lot("b", "2027-03-01")], "t1", now)).toBe("2027-03-01");
  });
  it("ignores expired, empty and other travelers' credits", () => {
    const credits = [lot("a", "2026-12-16"), lot("b", "2027-01-01", 0), lot("c", "2027-02-01", 500, "t2"), lot("d", "2027-09-09")];
    expect(creditExpiry(credits, "t1", now)).toBe("2027-09-09");
  });
  it("counts the last day itself, and is null with nothing spendable", () => {
    expect(creditExpiry([lot("a", "2026-12-17")], "t1", now)).toBe("2026-12-17");
    expect(creditExpiry([], "t1", now)).toBeNull();
    expect(creditExpiry([lot("a", "2026-01-01")], "t1", now)).toBeNull();
  });
});
