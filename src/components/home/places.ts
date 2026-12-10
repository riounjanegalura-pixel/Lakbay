import { publishedTrips, seedPublishedTrips, useDb, type TripView } from "@/lib/db/repo";
import { splitDestination } from "@/components/trips/trip-meta";

export const placesOf = (trips: { c: Pick<TripView["c"], "destination"> }[]) => [
  ...new Set(trips.map((t) => splitDestination(t.c.destination).place)),
];

let initialPlaces: string[] | null = null;
const firstPlaces = () => (initialPlaces ??= placesOf(seedPublishedTrips()));

/**
 * Destinations with open trips, for the home chips and the public footer. Before the browser
 * store has loaded (server HTML and the first client render) they come from the same sample data
 * the store starts from, so on a first visit the row is identical once the store loads.
 */
export function useOpenPlaces(): string[] {
  const db = useDb();
  return db ? placesOf(publishedTrips(db)) : firstPlaces();
}
