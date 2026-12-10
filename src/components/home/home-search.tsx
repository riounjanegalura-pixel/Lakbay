"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { MAX_SEATS, publishedTrips, useDb, type TripView } from "@/lib/db/repo";
import { formatDate, formatPeso } from "@/lib/format";
import { Icon } from "@/components/ui/icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/shadcn/select";
import { countMatching } from "@/components/trips/trip-filter";
import { useOpenPlaces } from "./places";

const monthsOf = (trips: TripView[]) => [...new Set(trips.map((t) => t.c.startDate.slice(0, 7)))].sort();

/** "Budget per joiner" sets the price ceiling (/trips reads `max`). */
const BUDGETS = [5000, 10000, 15000, 20000];

type Option = { value: string; label: string };

/** The value to show and submit: a choice that left the options (a month with no trips now) is "". */
export const offeredValue = (options: Option[], value: string) => (options.some((o) => o.value === value) ? value : "");

/** Radix items cannot hold an empty value; the hidden input still submits "" for this one. */
const ANY = "any";
const noSubscribe = () => () => {};

/**
 * One dropdown of the search. Server HTML and the first render are a native select, so the form
 * works before JavaScript; once mounted it is the shadcn Select, with a hidden input submitting
 * the same name and value. Each option counts the published trips it matches on its own.
 */
function SearchSelect({
  id,
  name,
  label,
  options,
  trips,
}: {
  id: string;
  name: "month" | "max" | "slots";
  label: string;
  /** The first option is the "no limit" one, with value "". */
  options: Option[];
  /** null while the store loads: no counts. */
  trips: TripView[] | null;
}) {
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [chosen, setValue] = useState("");
  const value = offeredValue(options, chosen);
  // The native select had focus when the Select replaced it.
  const refocus = useRef(false);

  return (
    <>
      <label htmlFor={id}>{label}</label>
      {mounted ? (
        <>
          <input type="hidden" name={name} value={value} />
          <Select value={value || ANY} onValueChange={(v) => setValue(v === ANY ? "" : v)}>
            <SelectTrigger
              id={id}
              className="ticket-control"
              ref={(el) => {
                if (!el || !refocus.current) return;
                refocus.current = false;
                el.focus();
              }}
            >
              <SelectValue>{(options.find((o) => o.value === value) ?? options[0]).label}</SelectValue>
            </SelectTrigger>
            <SelectContent position="popper" align="start" collisionPadding={8} className="ticket-menu">
              {options.map((o) => {
                const count = trips ? countMatching(trips, { [name]: o.value }) : null;
                return (
                  <SelectItem key={o.value} value={o.value || ANY} textValue={o.label}>
                    <span>{o.label}</span>
                    {count === null ? null : (
                      <span className="font-mono text-[0.8125rem] font-medium text-ink-3 tabular">
                        {count}
                        <span className="sr-only"> {count === 1 ? "trip" : "trips"}</span>
                      </span>
                    )}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </>
      ) : (
        // The ref keeps a choice, and the focus, from before JavaScript arrived.
        <select id={id} name={name} defaultValue="" ref={(el) => {
            if (el?.value) setValue(el.value);
            return () => {
              refocus.current = document.activeElement === el;
            };
          }}
          className="ticket-control"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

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
  const loaded = db ? publishedTrips(db) : null;
  const months = monthsOf(loaded ?? []);
  const places = useOpenPlaces();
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
                placeholder="Place or pickup point"
                className="ticket-control"
              />
            </div>
            <div className="ticket-field">
              <SearchSelect
                id={`${id}-month`}
                name="month"
                label="When"
                trips={loaded}
                options={[
                  { value: "", label: "Any month" },
                  ...months.map((m) => ({ value: m, label: formatDate(`${m}-15`, { month: "long", year: "numeric" }) })),
                ]}
              />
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
              <SearchSelect
                id={`${id}-max`}
                name="max"
                label="Budget per joiner"
                trips={loaded}
                options={[{ value: "", label: "Any budget" }, ...BUDGETS.map((b) => ({ value: String(b), label: `Up to ${formatPeso(b)}` }))]}
              />
            </div>
            <div id={`${id}-slots-field`} className="ticket-field ticket-field-extra">
              <SearchSelect
                id={`${id}-slots`}
                name="slots"
                label="How many of you"
                trips={loaded}
                options={[
                  { value: "", label: "Not sure yet" },
                  ...Array.from({ length: MAX_SEATS }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "Just me" : `${i + 1} of us` })),
                ]}
              />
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
