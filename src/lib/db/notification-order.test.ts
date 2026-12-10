import { describe, expect, it } from "vitest";
import { notificationsFor } from "./phase5-selectors";
import { createSeed } from "./seed";

describe("notification order", () => {
  it("puts unread ones on top, even when a read one is newer, then newest first", () => {
    const s = createSeed(new Date("2026-12-11T22:00:00+08:00"));
    const n = (id: string, at: string, read: boolean) => ({ id, userId: "u_x", title: id, body: "", href: "/", createdAt: at, read });
    s.notifications = [n("read-new", "2026-12-11T13:33:00.000Z", true), n("unread-old", "2026-12-11T06:48:00.000Z", false), n("unread-new", "2026-12-11T11:00:00.000Z", false)];
    expect(notificationsFor(s, "u_x").map((x) => x.id)).toEqual(["unread-new", "unread-old", "read-new"]);
  });
});
