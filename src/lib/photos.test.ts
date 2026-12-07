import { describe, expect, it } from "vitest";
import { coverOf, makeCover, sampleCover } from "./photos";

describe("trip photos", () => {
  it("makes the chosen photo the cover and keeps the rest in order", () => {
    expect(makeCover(["a", "b", "c", "d"], 2)).toEqual(["c", "a", "b", "d"]);
    expect(makeCover(["a", "b"], 0)).toEqual(["a", "b"]);
    expect(makeCover(["a", "b"], 5)).toEqual(["a", "b"]);
  });
  it("uses the first photo as the cover, or none", () => {
    expect(coverOf(["x", "y"])).toBe("x");
    expect(coverOf([])).toBeNull();
  });
  it("generates a small SVG cover", () => {
    const url = sampleCover("sea");
    expect(url.startsWith("data:image/svg+xml")).toBe(true);
    expect(url.length).toBeLessThan(4000);
  });
});
