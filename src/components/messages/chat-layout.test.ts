import { describe, expect, it } from "vitest";
import { dayLabel, layoutLog, timeOf } from "./chat-layout";

const NOW = new Date("2026-12-07T05:00:00Z"); // 1 PM, Dec 7 in Manila
const msg = (id: string, authorId: string, createdAt: string) => ({ id, authorId, text: id, createdAt });

describe("chat log layout", () => {
  it("names days Today, Yesterday, then the date", () => {
    expect(dayLabel("2026-12-07T01:00:00Z", NOW)).toBe("Today");
    expect(dayLabel("2026-12-06T01:00:00Z", NOW)).toBe("Yesterday");
    expect(dayLabel("2026-12-04T01:00:00Z", NOW)).toBe("Dec 4");
  });

  it("counts the day in Manila time, not UTC", () => {
    // 11 PM Dec 6 UTC is 7 AM Dec 7 in Manila.
    expect(dayLabel("2026-12-06T23:00:00Z", NOW)).toBe("Today");
  });

  it("formats the time of day", () => {
    expect(timeOf("2026-12-07T05:10:00Z")).toBe("1:10 PM");
  });

  it("puts the name once on a run by one person, within 5 minutes", () => {
    const items = layoutLog(
      [msg("a", "org", "2026-12-07T05:00:00Z"), msg("b", "org", "2026-12-07T05:03:00Z"), msg("c", "org", "2026-12-07T05:09:00Z"), msg("d", "me", "2026-12-07T05:10:00Z")],
      NOW,
    );
    const heads = items.filter((i) => i.kind === "message").map((i) => (i.kind === "message" ? i.head : null));
    expect(heads).toEqual([true, false, true, true]);
  });

  it("adds a day label when the day changes, and the New line before the first unread message", () => {
    const items = layoutLog(
      [msg("a", "org", "2026-12-06T05:00:00Z"), msg("b", "org", "2026-12-07T05:00:00Z"), msg("c", "org", "2026-12-07T05:01:00Z")],
      NOW,
      "c",
    );
    expect(items.map((i) => (i.kind === "day" ? `day:${i.label}` : i.kind === "new" ? "new" : i.message.id))).toEqual(["day:Yesterday", "a", "day:Today", "b", "new", "c"]);
    // The first unread message starts a fresh header.
    expect(items.find((i) => i.kind === "message" && i.message.id === "c")).toMatchObject({ head: true });
  });
});
