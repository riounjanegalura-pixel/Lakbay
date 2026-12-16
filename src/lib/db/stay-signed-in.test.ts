import { describe, expect, it } from "vitest";
import { dismissSignedOut, signIn, signOut } from "./actions";
import { createSeed } from "./seed";
import { IDLE_MS, SEEN_EVERY_MS, endIfIdle, markSeen, sessionIdle, shared } from "./sync";

const who = { email: "ana@example.test", passwordHash: createSeed().users.find((u) => u.id === "u_ana")!.passwordHash! };
const T0 = Date.parse("2026-12-15T08:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const login = (stay?: boolean) => signIn(createSeed(), { ...who, token: "a", stay, seenAt: iso(T0) }).state;

describe("keep me signed in", () => {
  it("a sign-in without it ends after 12 hours away, and one with it never does", () => {
    const plain = login(false);
    expect(sessionIdle(plain, T0 + IDLE_MS)).toBe(false);
    expect(sessionIdle(plain, T0 + IDLE_MS + 1)).toBe(true);
    const kept = login(true);
    expect(kept.staySignedIn).toBe(true);
    expect(sessionIdle(kept, T0 + 400 * 24 * 3_600_000)).toBe(false);
  });

  it("signs the browser out with a reason, and keeps nothing of the sign-in", () => {
    const ended = endIfIdle(login(false), T0 + IDLE_MS + 1);
    expect(ended).toMatchObject({ sessionUserId: null, sessionToken: undefined, signedOutIdle: true });
    expect(ended.lastSeenAt).toBeUndefined();
    expect(endIfIdle(login(true), T0 + 10 * IDLE_MS).sessionUserId).toBe("u_ana");
  });

  it("counts the time from the last visit, so someone still using the site stays in", () => {
    let s = login(false);
    for (let t = T0 + SEEN_EVERY_MS; t < T0 + 3 * IDLE_MS; t += 3_600_000) s = endIfIdle(markSeen(s, t), t);
    expect(s.sessionUserId).toBe("u_ana");
  });

  it("writes the time down at most once a minute, and only for a signed-in browser", () => {
    const s = login(false);
    expect(markSeen(s, T0 + 10_000)).toBe(s);
    expect(markSeen(s, T0 + SEEN_EVERY_MS).lastSeenAt).toBe(iso(T0 + SEEN_EVERY_MS));
    const out = signOut(s);
    expect(markSeen(out, T0 + SEEN_EVERY_MS)).toBe(out);
  });

  it("starts the clock for a sign-in made before this existed", () => {
    const old = { ...login(false), lastSeenAt: undefined };
    expect(sessionIdle(old, T0 + 5 * IDLE_MS)).toBe(false);
    expect(markSeen(old, T0).lastSeenAt).toBe(iso(T0));
  });

  it("never shares the choice or the time, signing out clears them, and the screen can be dismissed", () => {
    const s = login(true);
    expect(shared(s)).toMatchObject({ staySignedIn: undefined, lastSeenAt: undefined, signedOutIdle: undefined });
    expect(signOut(s)).toMatchObject({ staySignedIn: undefined, lastSeenAt: undefined });
    const ended = endIfIdle(login(false), T0 + IDLE_MS + 1);
    expect(dismissSignedOut(ended).signedOutIdle).toBeUndefined();
  });

  it("a new sign-in clears an earlier signed-out reason", () => {
    const ended = endIfIdle(login(false), T0 + IDLE_MS + 1);
    const again = signIn(ended, { ...who, token: "b", stay: true, seenAt: iso(T0 + IDLE_MS + 5) }).state;
    expect(again).toMatchObject({ sessionUserId: "u_ana", staySignedIn: true, signedOutIdle: undefined });
  });
});
