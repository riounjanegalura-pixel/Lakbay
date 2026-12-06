"use client";

import Link from "next/link";
import { useState } from "react";
import { MAX_SEATS, publishedTrips, seedPublishedTrips, useDb, type TripView } from "@/lib/db/repo";
import { formatDate, formatPeso } from "@/lib/format";
import { Icon } from "@/components/ui/icon";
import { splitDestination } from "@/components/trips/trip-meta";

const placesOf = (trips: TripView[]) => [...new Set(trips.map((t) => splitDestination(t.c.destination).place))];
const monthsOf = (trips: TripView[]) => [...new Set(trips.map((t) => t.c.startDate.slice(0, 7)))].sort();

/**
 * The destination links before the browser store has loaded (server HTML and the first client
 * render). They come from the same sample data the store starts from, so on a first visit the row
 * is identical once the store loads and nothing below it moves. Each is a plain search link.
 */
let initialPlaces: string[] | null = null;
const firstPlaces = () => (initialPlaces ??= placesOf(seedPublishedTrips()));

/** "Budget per joiner" sets the price ceiling (/trips reads `max`). */
const BUDGETS = [5000, 10000, 15000, 20000];

/**
 * The hero search as a printed ticket: four fields, a dashed tear line, then the page's one
 * orange button. A plain GET form to /trips, so it works before any JavaScript loads. Every
 * field is a filter /trips already reads: `q` (destination, meeting point, trip or organizer), `month`,
 * `max` (price per joiner) and `slots` (at least that many open slots). Month options come
 * from the trips on sale, so they appear once the store has loaded; until then "Any month".
 *
 * Home renders it twice (signed out in the hero, signed in under "Your trips"; CSS shows one), so
 * `id` keeps the two forms' field ids apart. `quiet`: a booking that needs the traveler holds the
 * page's one orange button, so Search trips is outlined.
 */
export function HomeSearch({ id = "home", quiet = false, className = "mt-8 md:mt-10" }: { id?: string; quiet?: boolean; className?: string }) {
  const db = useDb();
  const trips = db ? publishedTrips(db) : [];
  const months = monthsOf(trips);
  const places = db ? placesOf(trips) : firstPlaces();
  const [more, setMore] = useState(false);

  return (
    <>
      <div className={`ticket-search-wrap ${className}`}>
        <form action="/trips" method="get" role="search" aria-label="Trips" className={quiet ? "ticket ticket-search" : "ticket ticket-search shadow-lift"} data-more={more}>
          <div className="ticket-search-fields">
            <div className="ticket-field">
              <label htmlFor={`${id}-q`}>Where to</label>
              <input
                id={`${id}-q`}
                name="q"
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                spellCheck={false}
                placeholder="Sagada, or your area: Cubao, Bulacan…"
              />
            </div>
            <div className="ticket-field">
              <label htmlFor={`${id}-month`}>When</label>
              <select id={`${id}-month`} name="month" defaultValue="">
                <option value="">Any month</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatDate(`${m}-15`, { month: "long", year: "numeric" })}
                  </option>
                ))}
              </select>
            </div>
            <div className="ticket-search-more">
              <button
                type="button"
                aria-expanded={more}
                aria-controls={`${id}-max-field ${id}-slots-field`}
                onClick={() => setMore((m) => !m)}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-harbor underline-offset-4 hover:underline"
              >
                <Icon name="sliders" size={16} />
                {more ? "Fewer filters" : "More filters: budget, group size"}
              </button>
            </div>
            <div id={`${id}-max-field`} className="ticket-field ticket-field-extra">
              <label htmlFor={`${id}-max`}>Budget per joiner</label>
              <select id={`${id}-max`} name="max" defaultValue="">
                <option value="">Any budget</option>
                {BUDGETS.map((b) => (
                  <option key={b} value={b}>
                    Up to {formatPeso(b)}
                  </option>
                ))}
              </select>
            </div>
            <div id={`${id}-slots-field`} className="ticket-field ticket-field-extra">
              <label htmlFor={`${id}-slots`}>How many of you</label>
              <select id={`${id}-slots`} name="slots" defaultValue="">
                <option value="">Not sure yet</option>
                {Array.from({ length: MAX_SEATS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "Just me" : `${n} of us`}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="perforation" aria-hidden="true" />
          <div className="perforation-v" aria-hidden="true" />
          <div className="ticket-search-action">
            <button type="submit" className={`btn ${quiet ? "btn-secondary" : "btn-primary"} min-h-14 w-full px-7 text-[1.0625rem]`}>
              <Icon name="search" size={20} />
              Search trips
            </button>
          </div>
        </form>
      </div>

      {places.length > 0 ? (
        <nav aria-label="Destinations with open trips" className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {places.map((p) => (
              <li key={p}>
                <Link
                  href={`/trips?q=${encodeURIComponent(p)}`}
                  className="inline-flex min-h-11 max-w-full items-center rounded-full border border-line-2 bg-card px-3.5 text-sm font-medium text-harbor-ink no-underline transition-colors hover:border-harbor hover:bg-harbor-wash"
                >
                  {p}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </>
  );
}
