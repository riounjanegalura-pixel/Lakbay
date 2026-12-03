import { describe, expect, it } from "vitest";
import { formatDateRange, formatRefundWindow, tripDays } from "./format";

describe("formatRefundWindow", () => {
  it("reads a 0-day window as the day before departure, since refunds close on the start day", () =>
    expect(formatRefundWindow(0)).toBe("until the day before departure"));
  it("singular day", () => expect(formatRefundWindow(1)).toBe("up to 1 day before departure"));
  it("plural days", () => expect(formatRefundWindow(14)).toBe("up to 14 days before departure"));
  it("reads no set window like a 0-day window, since refunds still close on the start day", () => {
    expect(formatRefundWindow(undefined)).toBe("until the day before departure");
    expect(formatRefundWindow(null)).toBe("until the day before departure");
  });
  it("names the date the window counts from after a move", () => {
    expect(formatRefundWindow(14, "the original departure date")).toBe("up to 14 days before the original departure date");
    expect(formatRefundWindow(0, "the original departure date")).toBe("until the day before the original departure date");
  });
});

describe("formatDateRange", () => {
  it("same month", () => expect(formatDateRange("2026-12-11", "2026-12-13")).toBe("Dec 11\u201313, 2026"));
  it("same year, different month", () => expect(formatDateRange("2026-11-29", "2026-12-02")).toBe("Nov 29 \u2013 Dec 2, 2026"));
  it("across years", () => expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 \u2013 Jan 2, 2027"));
  it("single day", () => expect(formatDateRange("2026-12-11", "2026-12-11")).toBe("Dec 11, 2026"));
  it("counts days inclusively", () => expect(tripDays("2026-12-11", "2026-12-13")).toBe(3));
});
