import { describe, expect, it } from "vitest";
import { dmChannel, markChatRead, postAnnouncement, sendMessage } from "./actions";
import { notificationsFor } from "./phase5-selectors";
import { createSeed } from "./seed";

const NOW = new Date("2026-12-01T02:00:00Z");
const later = (n: number) => new Date(NOW.getTime() + n * 60_000);

describe("traveler notifications", () => {
  it("keeps one unread row per conversation, counting up under the business name", () => {
    const s0 = createSeed(NOW);
    const pkg = s0.packages[0];
    const brand = s0.organizers.find((o) => o.userId === pkg.organizerId)!.brand;
    const channel = dmChannel(pkg.id, "u_ben");
    const before = notificationsFor(s0, "u_ben").length;
    let s = sendMessage(s0, { channel, authorId: pkg.organizerId, text: "One" }, later(1));
    s = sendMessage(s, { channel, authorId: pkg.organizerId, text: "Two" }, later(2));
    s = sendMessage(s, { channel, authorId: pkg.organizerId, text: "Three" }, later(3));
    const rows = notificationsFor(s, "u_ben");
    expect(rows).toHaveLength(before + 1);
    expect(rows[0]).toMatchObject({ title: `3 new messages from ${brand}`, count: 3, read: false });
    expect(rows[0].body).toContain("Three");

    // Read it, and the next reply starts a new row.
    s = markChatRead(s, { userId: "u_ben", channel });
    s = sendMessage(s, { channel, authorId: pkg.organizerId, text: "Four" }, later(4));
    expect(notificationsFor(s, "u_ben")).toHaveLength(before + 2);
    expect(notificationsFor(s, "u_ben")[0].title).toBe(`New message from ${brand}`);
  });

  it("opens the joiner's own group page from an announcement", () => {
    const s0 = createSeed(NOW);
    const b = s0.bookings.find((x) => x.status === "confirmed")!;
    const organizerId = s0.packages.find((p) => p.id === b.packageId)!.organizerId;
    const s = postAnnouncement(s0, { packageId: b.packageId, organizerId, title: "Meet early", text: "9 PM." }, later(1));
    expect(notificationsFor(s, b.travelerId)[0].href).toMatch(new RegExp(`^/bookings/bk_[^/]+/group$`));
  });
});
