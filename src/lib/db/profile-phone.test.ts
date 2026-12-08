import { describe, expect, it } from "vitest";
import { PHONE_ERROR, updateProfile } from "./actions";
import { createSeed } from "./seed";

const s0 = createSeed(new Date("2026-12-01T02:00:00Z"));
const ana = s0.users.find((u) => u.email === "ana@example.test")!;
const save = (phone: string, name = ana.name) => updateProfile(s0, { userId: ana.id, name, phone }).users.find((u) => u.id === ana.id)!;

describe("profile mobile number", () => {
  it("accepts a Philippine number or blank", () => {
    expect(save("+63 917 555 0142").phone).toBe("+63 917 555 0142");
    expect(save("").phone).toBe("");
  });

  it("refuses anything else, but never blocks a name change over an old number", () => {
    expect(() => save("abc")).toThrow(PHONE_ERROR);
    expect(() => save("12345")).toThrow(PHONE_ERROR);
    const old = { ...s0, users: s0.users.map((u) => (u.id === ana.id ? { ...u, phone: "old number" } : u)) };
    expect(updateProfile(old, { userId: ana.id, name: "Ana R.", phone: "old number" }).users.find((u) => u.id === ana.id)!.name).toBe("Ana R.");
  });
});
