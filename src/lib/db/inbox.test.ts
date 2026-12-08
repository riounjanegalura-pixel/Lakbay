import { describe, expect, it } from "vitest";
import { dmChannel, markChatRead, sendMessage } from "./actions";
import { travelerInbox } from "./phase5-selectors";
import { createSeed } from "./seed";

describe("a traveler's inbox", () => {
  const s0 = createSeed(new Date("2026-12-01T02:00:00Z"));
  const pkg = s0.packages[0];
  const ben = "u_ben";
  const channel = dmChannel(pkg.id, ben);
  const later = (n: number) => new Date(Date.UTC(2030, 0, 1, 0, n));

  it("counts the organizer's replies as unread, not your own question", () => {
    let s = sendMessage(s0, { channel, authorId: ben, text: "Parking?" }, later(1));
    expect(travelerInbox(s, ben).find((r) => r.channel === channel)?.unread).toBe(0);
    s = sendMessage(s, { channel, authorId: pkg.organizerId, text: "Yes." }, later(2));
    const row = travelerInbox(s, ben)[0];
    expect(row).toMatchObject({ kind: "dm", channel, unread: 1 });
  });

  it("reading a conversation clears its count and its notifications", () => {
    let s = sendMessage(s0, { channel, authorId: ben, text: "Parking?" }, later(1));
    s = sendMessage(s, { channel, authorId: pkg.organizerId, text: "Yes." }, later(2));
    const href = `/messages?thread=${encodeURIComponent(channel)}`;
    expect(s.notifications.some((n) => n.userId === ben && n.href === href && !n.read)).toBe(true);
    s = markChatRead(s, { userId: ben, channel });
    expect(travelerInbox(s, ben)[0].unread).toBe(0);
    expect(s.notifications.some((n) => n.userId === ben && n.href === href && !n.read)).toBe(false);
    expect(markChatRead(s, { userId: ben, channel })).toBe(s);
  });

  it("lists a group chat only for a confirmed or completed booking, once it has a message", () => {
    const b = s0.bookings.find((x) => x.status === "confirmed")!;
    const organizer = s0.packages.find((p) => p.id === b.packageId)!.organizerId;
    const group = `group:${b.packageId}`;
    const empty = { ...s0, messages: s0.messages.filter((m) => m.channel !== group) };
    expect(travelerInbox(empty, b.travelerId).some((r) => r.channel === group)).toBe(false);
    const s = sendMessage(empty, { channel: group, authorId: organizer, text: "See you." }, later(3));
    expect(travelerInbox(s, b.travelerId)[0]).toMatchObject({ kind: "group", channel: group, bookingId: b.id, unread: 1 });
    const cancelled = { ...s, bookings: s.bookings.map((x) => (x.travelerId === b.travelerId && x.packageId === b.packageId ? { ...x, status: "cancelled" as const } : x)) };
    expect(travelerInbox(cancelled, b.travelerId).some((r) => r.channel === group)).toBe(false);
  });
});
