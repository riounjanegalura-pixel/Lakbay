import { describe, expect, it } from "vitest";
import { placesOf } from "./places";

describe("placesOf", () => {
  it("lists each place once, without its region, in trip order", () => {
    const trips = ["Sagada, Mountain Province", "Siargao", "Sagada, Mountain Province"].map((destination) => ({ c: { destination } }));
    expect(placesOf(trips)).toEqual(["Sagada", "Siargao"]);
  });
});
