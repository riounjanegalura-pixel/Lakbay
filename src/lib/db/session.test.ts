import { describe, expect, it } from "vitest";
import { signIn, signOut } from "./actions";
import { createSeed } from "./seed";
import { dropLegacySession, sessionReplaced, shared } from "./sync";

const who = { email: "ana@example.test", passwordHash: createSeed().users.find((u) => u.id === "u_ana")!.passwordHash! };

describe("one account, one signed-in browser", () => {
  it("ends the older sign-in when the account signs in somewhere else", () => {
    const first = signIn(createSeed(), { ...who, token: "a" }).state;
    expect(sessionReplaced(first)).toBe(false);
    const second = signIn({ ...shared(first), sessionUserId: null }, { ...who, token: "b" }).state;
    // The first browser takes the newer shared data and keeps its own token.
    expect(sessionReplaced({ ...shared(second), sessionUserId: "u_ana", sessionToken: "a" })).toBe(true);
    expect(sessionReplaced(second)).toBe(false);
  });

  it("never shares the browser's own token", () => {
    const s = signIn(createSeed(), { ...who, token: "a" }).state;
    expect(shared(s).sessionToken).toBeUndefined();
    expect(signOut(s).sessionToken).toBeUndefined();
  });

  it("clears a saved sign-in that never went through the sign-in page", () => {
    expect(dropLegacySession(createSeed()).sessionUserId).toBeNull();
    const s = signIn(createSeed(), { ...who, token: "a" }).state;
    expect(dropLegacySession(s).sessionUserId).toBe("u_ana");
  });
});
