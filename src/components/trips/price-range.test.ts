import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import { priceBoundsOf } from "./price-range";
import { isoOfDay } from "../bookings/birth-date-field";

describe("priceBoundsOf", () => {
  it("rounds the cheapest and dearest trip out to whole ₱500 steps", () => {
    expect(priceBoundsOf([4200, 18900, 3300])).toEqual([3000, 19000]);
  });

  it("keeps a usable range with one price or none", () => {
    expect(priceBoundsOf([5000])).toEqual([5000, 5500]);
    expect(priceBoundsOf([])).toEqual([0, 20000]);
  });
});

describe("isoOfDay", () => {
  it("stores a picked birth date as YYYY-MM-DD", () => {
    expect(isoOfDay(dayjs("1995-04-12"))).toBe("1995-04-12");
  });

  it("gives an empty value for no date or a half-typed one", () => {
    expect(isoOfDay(null)).toBe("");
    expect(isoOfDay(dayjs("not a date"))).toBe("");
  });
});
