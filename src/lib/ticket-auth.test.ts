import { describe, expect, it } from "vitest";
import { createSeed } from "./db/seed";
import { DEMO_PASSWORD } from "./password";
import { ticketOrganizer, ticketRecipient } from "./ticket-auth";

describe("ticketOrganizer", () => {
  const s = createSeed();

  it("finds the organizer whose email and password match, ignoring case and spaces in the email", async () => {
    expect((await ticketOrganizer(s.users, " Marco@Example.test ", DEMO_PASSWORD))?.id).toBe("u_org1");
  });

  it("finds nobody for a wrong password, an unknown email, or a traveler", async () => {
    expect(await ticketOrganizer(s.users, "marco@example.test", "wrong-password1")).toBeNull();
    expect(await ticketOrganizer(s.users, "nobody@example.test", DEMO_PASSWORD)).toBeNull();
    const traveler = s.users.find((u) => u.role === "traveler")!;
    expect(await ticketOrganizer(s.users, traveler.email, DEMO_PASSWORD)).toBeNull();
  });

  it("finds nobody when the account has no password saved", async () => {
    const users = s.users.map((u) => (u.id === "u_org1" ? { ...u, salt: undefined, passwordHash: undefined } : u));
    expect(await ticketOrganizer(users, "marco@example.test", DEMO_PASSWORD)).toBeNull();
  });
});

describe("ticketRecipient", () => {
  it("is the person who made the booking, from the record", () => {
    const s = createSeed();
    expect(ticketRecipient(s, "bk_107")?.id).toBe("u_ben");
    expect(ticketRecipient(s, "bk_nope")).toBeNull();
  });
});
