import { describe, expect, it } from "vitest";
import { countMatching, matchesFilters } from "./trip-filter";

const trip = (startDate: string, pricePerSeat: number, slotsLeft: number) => ({
  c: { name: "Trip", destination: "Sagada", meetingPoint: "Cubao", startDate, pricePerSeat, international: false },
  organizer: { brand: "Brand" },
  pkg: { organizerId: "o1" },
  slotsLeft,
});

const trips = [trip("2027-01-10", 4000, 0), trip("2027-01-25", 5000, 2), trip("2027-02-03", 12000, 6)];

describe("countMatching", () => {
  it("counts by start month", () => {
    expect(countMatching(trips, { month: "2027-01" })).toBe(2);
    expect(countMatching(trips, { month: "2027-03" })).toBe(0);
  });
  it("counts at or under the price ceiling", () => {
    expect(countMatching(trips, { max: "5000" })).toBe(2);
  });
  it("counts trips with at least that many open slots", () => {
    expect(countMatching(trips, { slots: "1" })).toBe(2);
    expect(countMatching(trips, { slots: "3" })).toBe(1);
  });
  it("counts every trip for an empty choice", () => {
    expect(countMatching(trips, { month: "", max: "", slots: "" })).toBe(3);
  });
});

describe("matchesFilters", () => {
  it("applies the rest of the /trips filters too", () => {
    const t = trips[1];
    expect(matchesFilters(t, { q: "cubao", min: "5000", org: "o1", type: "domestic" })).toBe(true);
    expect(matchesFilters(t, { q: "siargao" })).toBe(false);
    expect(matchesFilters(t, { min: "5001" })).toBe(false);
    expect(matchesFilters(t, { org: "o2" })).toBe(false);
    expect(matchesFilters(t, { type: "international" })).toBe(false);
  });
});
