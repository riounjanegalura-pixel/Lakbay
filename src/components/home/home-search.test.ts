import { describe, expect, it } from "vitest";
import { offeredValue } from "./home-search";

const options = [
  { value: "", label: "Any month" },
  { value: "2027-01", label: "January 2027" },
];

describe("offeredValue", () => {
  it("keeps a choice that is still offered", () => expect(offeredValue(options, "2027-01")).toBe("2027-01"));
  it("drops a month that left the options", () => expect(offeredValue(options, "2026-12")).toBe(""));
});
