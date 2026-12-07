import { describe, expect, it } from "vitest";
import { compare, compareMode } from "./compare-store";

describe("compare mode", () => {
  it("clears the picks when it turns off", () => {
    compareMode.set(true);
    compare.toggle("a", "A");
    compare.toggle("b", "B");
    compareMode.set(false);
    expect(compare.toggle("c", "C")).toBe("added");
    compare.clear();
  });
});
