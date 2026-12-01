import { describe, expect, it } from "vitest";
import { formatDateRange, tripDays } from "./format";

describe("formatDateRange", () => {
  it("same month", () => expect(formatDateRange("2026-12-11", "2026-12-13")).toBe("Dec 11\u201313, 2026"));
  it("same year, different month", () => expect(formatDateRange("2026-11-29", "2026-12-02")).toBe("Nov 29 \u2013 Dec 2, 2026"));
  it("across years", () => expect(formatDateRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 \u2013 Jan 2, 2027"));
  it("single day", () => expect(formatDateRange("2026-12-11", "2026-12-11")).toBe("Dec 11, 2026"));
  it("counts days inclusively", () => expect(tripDays("2026-12-11", "2026-12-13")).toBe(3));
});
