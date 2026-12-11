import { describe, expect, it } from "vitest";
import { DEMO_PASSWORD, SEED_HASH, SEED_SALT, hashPassword, newSalt, passwordError } from "./password";

const RULE = "Use 8 or more characters with a letter and a number.";

describe("passwordError", () => {
  it("enforces 8+ characters with a letter and a number", () => {
    expect(passwordError("short1")).toBe(RULE);
    expect(passwordError("longenough1")).toBeNull();
    expect(passwordError("12345678")).toBe(RULE);
    expect(passwordError("abcdefgh")).toBe(RULE);
  });
});

describe("hashPassword", () => {
  it("is stable for equal input and differs per salt", async () => {
    expect(await hashPassword("longenough1", "s1")).toBe(await hashPassword("longenough1", "s1"));
    expect(await hashPassword("longenough1", "s1")).not.toBe(await hashPassword("longenough1", "s2"));
  });
  it("matches the precomputed seed hash for the demo password", async () => {
    expect(await hashPassword(DEMO_PASSWORD, SEED_SALT)).toBe(SEED_HASH);
  });
  it("makes distinct salts", () => {
    expect(newSalt()).not.toBe(newSalt());
  });
});
