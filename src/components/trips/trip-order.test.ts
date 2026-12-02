import { describe, expect, it } from "vitest";
import { splitByOpen } from "./trip-order";

describe("splitByOpen", () => {
  it("moves full trips after joinable ones and keeps the sort inside each group", () => {
    const sorted = [
      { id: "moalboal", isFull: true },
      { id: "sagada", isFull: false },
      { id: "coron", isFull: true },
      { id: "siargao", isFull: false },
    ];
    const { open, full } = splitByOpen(sorted);
    expect(open.map((t) => t.id)).toEqual(["sagada", "siargao"]);
    expect(full.map((t) => t.id)).toEqual(["moalboal", "coron"]);
  });

  it("returns empty groups when there is nothing to split", () => {
    expect(splitByOpen([])).toEqual({ open: [], full: [] });
  });
});
