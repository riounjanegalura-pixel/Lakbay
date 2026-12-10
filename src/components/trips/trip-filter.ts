import { matchesTripSearch, type TripView } from "@/lib/db/repo";

/** The filters as /trips reads them from the address; empty or missing means "no limit". */
export type TripFilters = Partial<Record<"q" | "min" | "max" | "month" | "slots" | "org" | "type", string>>;

type Filterable = {
  c: Pick<TripView["c"], "name" | "destination" | "meetingPoint" | "startDate" | "pricePerSeat" | "international">;
  organizer: Pick<TripView["organizer"], "brand">;
  pkg: Pick<TripView["pkg"], "organizerId">;
  slotsLeft: number;
};

export const toInt = (s = "") => {
  const n = Number.parseInt(s.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};

export function matchesFilters(t: Filterable, f: TripFilters): boolean {
  const min = toInt(f.min);
  const max = toInt(f.max);
  const slots = toInt(f.slots);
  if (!matchesTripSearch(t, f.q ?? "")) return false;
  if (min !== null && t.c.pricePerSeat < min) return false;
  if (max !== null && t.c.pricePerSeat > max) return false;
  if (f.month && t.c.startDate.slice(0, 7) !== f.month) return false;
  if (slots !== null && t.slotsLeft < slots) return false;
  if (f.org && t.pkg.organizerId !== f.org) return false;
  if (f.type && (t.c.international ? "international" : "domestic") !== f.type) return false;
  return true;
}

/** How many trips /trips would list for these filters (full trips included, as there). */
export const countMatching = (trips: Filterable[], f: TripFilters): number => trips.filter((t) => matchesFilters(t, f)).length;
