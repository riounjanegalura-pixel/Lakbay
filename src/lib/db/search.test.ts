import { describe, expect, it } from "vitest";
import { matchesTripSearch } from "./selectors";

const trip = {
  c: { name: "Sagada weekend", destination: "Sagada, Mountain Province", meetingPoint: "Petron Station, Balagtas, Bulacan, 9:00 PM" },
  organizer: { brand: "Bundok at Bayan" },
};

describe("trip search", () => {
  it("finds a trip by its meeting point, in any word order and any case", () => {
    for (const q of ["bulacan", "BALAGTAS", "balagtas bulacan", "bulacan, balagtas", "  "]) expect(matchesTripSearch(trip, q)).toBe(true);
  });

  it("still finds by destination, name and organizer, and rejects what is not there", () => {
    for (const q of ["sagada", "weekend", "bundok"]) expect(matchesTripSearch(trip, q)).toBe(true);
    expect(matchesTripSearch(trip, "cubao")).toBe(false);
    expect(matchesTripSearch(trip, "balagtas cubao")).toBe(false);
  });
});
