import { describe, expect, it } from "vitest";
import { dmChannel, markChatRead, sendMessage } from "./actions";
import { chatStatus } from "./phase5-selectors";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const channel = "group:pk_test";

function withMessages(): { s: DbState; me: string; other: string } {
  const s = createSeed(NOW);
  const [me, other] = s.users.filter((u) => u.role === "traveler").map((u) => u.id);
  s.messages = [
    { id: "m1", channel, authorId: other, text: "Hello", createdAt: "2026-12-01T03:00:00.000Z" },
    { id: "m2", channel, authorId: me, text: "Hi", createdAt: "2026-12-01T03:05:00.000Z" },
    { id: "m3", channel, authorId: other, text: "Rides?", createdAt: "2026-12-01T03:10:00.000Z" },
    { id: "m4", channel: "group:other", authorId: other, text: "Elsewhere", createdAt: "2026-12-01T03:11:00.000Z" },
  ];
  return { s, me, other };
}

describe("group chat unread", () => {
  it("counts only other people's messages in this chat, and the total", () => {
    const { s, me } = withMessages();
    expect(chatStatus(s, me, channel)).toMatchObject({ unread: 2, total: 3 });
  });

  it("marks everything read, then only newer messages are unread", () => {
    const { s, me, other } = withMessages();
    const read = markChatRead(s, { userId: me, channel });
    expect(chatStatus(read, me, channel)).toMatchObject({ unread: 0, total: 3 });
    const more = { ...read, messages: [...read.messages, { id: "m5", channel, authorId: other, text: "Late", createdAt: "2026-12-01T04:00:00.000Z" }] };
    expect(chatStatus(more, me, channel)).toMatchObject({ unread: 1, total: 4 });
  });

  it("changes nothing when there is nothing newer, or no messages", () => {
    const { s, me } = withMessages();
    const read = markChatRead(s, { userId: me, channel });
    expect(markChatRead(read, { userId: me, channel })).toBe(read);
    expect(markChatRead(s, { userId: me, channel: "group:empty" })).toBe(s);
  });

  it("is kept per person", () => {
    const { s, me, other } = withMessages();
    const read = markChatRead(s, { userId: me, channel });
    expect(chatStatus(read, other, channel).unread).toBe(1);
  });
});

describe("an organizer opening a question", () => {
  it("reads its notification too", () => {
    const now = new Date("2026-11-03T09:00:00+08:00");
    const channel = dmChannel("pk_siargao", "u_ben");
    const sent = sendMessage(createSeed(now), { channel, authorId: "u_ben", text: "Is lunch included?" }, now);
    const mine = (s: typeof sent) => s.notifications.find((n) => n.userId === "u_org1" && n.href.startsWith("/organizer/messages?thread="))!;
    expect(mine(sent).read).toBe(false);
    expect(mine(markChatRead(sent, { userId: "u_org1", channel })).read).toBe(true);
  });
});
