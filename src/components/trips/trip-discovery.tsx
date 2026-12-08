"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { MAX_SEATS, matchesTripSearch, publishedTrips, useDb, type TripView } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input, Select, SelectField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Loading } from "@/components/ui/surface";
import { CompareModeButton, CompareTray } from "@/components/compare/compare-picker";
import { TripCard, TripCardSkeleton } from "./trip-card";
import { TripTabs } from "./save-trip";
import { splitByOpen } from "./trip-order";
import { PriceRange, priceBoundsOf } from "./price-range";

type Sort = "soonest" | "price_asc" | "price_desc" | "slots";

interface Filters {
  q: string;
  min: string;
  max: string;
  month: string;
  slots: string;
  org: string;
  type: string;
  sort: Sort;
}

const EMPTY: Filters = { q: "", min: "", max: "", month: "", slots: "", org: "", type: "", sort: "soonest" };
const SORTS: { value: Sort; label: string }[] = [
  { value: "soonest", label: "Leaving soonest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "slots", label: "Most slots left" },
];

function fromParams(p: URLSearchParams): Filters {
  const sort = p.get("sort") as Sort | null;
  return {
    q: p.get("q") ?? "",
    min: p.get("min") ?? "",
    max: p.get("max") ?? "",
    month: p.get("month") ?? "",
    slots: p.get("slots") ?? "",
    org: p.get("org") ?? "",
    type: ["domestic", "international"].includes(p.get("type") ?? "") ? p.get("type")! : "",
    sort: sort && SORTS.some((s) => s.value === sort) ? sort : "soonest",
  };
}

function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  (Object.keys(f) as (keyof Filters)[]).forEach((k) => {
    const v = f[k].trim();
    if (v && !(k === "sort" && v === "soonest")) p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
}

const toInt = (s: string) => {
  const n = Number.parseInt(s.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
};

function apply(trips: TripView[], f: Filters): TripView[] {
  const q = f.q;
  const min = toInt(f.min);
  const max = toInt(f.max);
  const slots = toInt(f.slots);
  const out = trips.filter((t) => {
    if (!matchesTripSearch(t, q)) return false;
    if (min !== null && t.c.pricePerSeat < min) return false;
    if (max !== null && t.c.pricePerSeat > max) return false;
    if (f.month && t.c.startDate.slice(0, 7) !== f.month) return false;
    if (slots !== null && t.slotsLeft < slots) return false;
    if (f.org && t.pkg.organizerId !== f.org) return false;
    if (f.type && (t.c.international ? "international" : "domestic") !== f.type) return false;
    return true;
  });
  const by: Record<Sort, (a: TripView, b: TripView) => number> = {
    soonest: (a, b) => a.c.startDate.localeCompare(b.c.startDate),
    price_asc: (a, b) => a.c.pricePerSeat - b.c.pricePerSeat,
    price_desc: (a, b) => b.c.pricePerSeat - a.c.pricePerSeat,
    slots: (a, b) => b.slotsLeft - a.slotsLeft || a.c.startDate.localeCompare(b.c.startDate),
  };
  return [...out].sort(by[f.sort]);
}

function TripList({ trips }: { trips: TripView[] }) {
  return (
    <ul className="trip-grid">
      {trips.map((t) => (
        <li key={t.pkg.id} className="flex">
          <div className="flex w-full [&>article]:w-full">
            <TripCard trip={t} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function activeCount(f: Filters) {
  return [f.min, f.max, f.month, f.slots, f.org, f.type].filter((v) => v.trim() !== "").length;
}

export function TripDiscovery() {
  const db = useDb();
  const router = useRouter();
  const params = useSearchParams();
  const [f, setF] = useState<Filters>(() => fromParams(new URLSearchParams(params.toString())));
  const [sheetOpen, setSheetOpen] = useState(false);

  // Keep the URL in step so Back from a trip returns to the same results.
  useEffect(() => {
    const next = toQuery(f);
    if (next !== (params.toString() ? `?${params.toString()}` : "")) router.replace(`/trips${next}`, { scroll: false });
  }, [f, params, router]);

  const all = useMemo(() => (db ? publishedTrips(db) : []), [db]);
  const results = useMemo(() => apply(all, f), [all, f]);
  const groups = useMemo(() => splitByOpen(results), [results]);
  const months = useMemo(() => [...new Set(all.map((t) => t.c.startDate.slice(0, 7)))].sort(), [all]);
  const priceBounds = useMemo(() => priceBoundsOf(all.map((t) => t.c.pricePerSeat)), [all]);
  const organizers = useMemo(() => {
    const m = new Map<string, string>();
    all.forEach((t) => m.set(t.pkg.organizerId, t.organizer.brand));
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all]);

  const set = (patch: Partial<Filters>) => setF((cur) => ({ ...cur, ...patch }));
  const clearFilters = () => setF((cur) => ({ ...EMPTY, q: cur.q, sort: cur.sort }));
  const n = activeCount(f);

  const filterFields = (prefix: string) => (
    <div className="space-y-5">
      <SelectField label="Domestic or international" value={f.type} onChange={(e) => set({ type: e.target.value })}>
        <option value="">All trips</option>
        <option value="domestic">Domestic</option>
        <option value="international">International</option>
      </SelectField>
      <PriceRange
        id={`${prefix}-price`}
        bounds={priceBounds}
        min={toInt(f.min)}
        max={toInt(f.max)}
        onChange={(min, max) => set({ min: min === null ? "" : String(min), max: max === null ? "" : String(max) })}
      />
      <SelectField label="Departure month" value={f.month} onChange={(e) => set({ month: e.target.value })}>
        <option value="">Any month</option>
        {months.map((m) => (
          <option key={m} value={m}>
            {formatDate(`${m}-15`, { month: "long", year: "numeric" })}
          </option>
        ))}
      </SelectField>
      <SelectField label="Open slots" value={f.slots} onChange={(e) => set({ slots: e.target.value })}>
        <option value="">Any, including full trips</option>
        {Array.from({ length: MAX_SEATS }, (_, i) => i + 1).map((k) => (
          <option key={k} value={k}>
            {k === 1 ? "At least 1 open slot" : `At least ${k} open slots`}
          </option>
        ))}
      </SelectField>
      <SelectField label="Organizer" value={f.org} onChange={(e) => set({ org: e.target.value })}>
        <option value="">All organizers</option>
        {organizers.map(([id, brand]) => (
          <option key={id} value={id}>
            {brand}
          </option>
        ))}
      </SelectField>
    </div>
  );

  return (
    <>
      <header className="mb-5 md:mb-7">
        <h1 className="text-3xl font-bold md:text-4xl">Trips</h1>
        <p className="mt-1 text-ink-2">Group trips in the Philippines and abroad, open for requests.</p>
      </header>
      <TripTabs active="all" className="mb-5" />

      {/* Filters beside the results from 1024px. The 1.5rem gap (2rem from 1536px) keeps two cards beside them at 1024 and three at 1440. */}
      <div className="lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:items-start lg:gap-6 2xl:gap-8">
        <aside aria-labelledby="filters-heading" className="sticky top-6 hidden rounded-lg border border-line bg-card p-5 shadow-paper lg:block">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="filters-heading" className="text-lg font-semibold">
              Filters
            </h2>
            {n > 0 ? (
              <button type="button" onClick={clearFilters} className="text-sm font-semibold text-harbor underline-offset-4 hover:underline">
                Clear {n}
              </button>
            ) : null}
          </div>
          {filterFields("side")}
        </aside>

        <div className="min-w-0">
          <form role="search" aria-label="Trips" onSubmit={(e) => e.preventDefault()} className="relative">
            <label htmlFor="trip-search" className="sr-only">
              Search by destination, meeting point, trip or organizer
            </label>
            <Icon name="search" size={20} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <Input
              id="trip-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={f.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder="Search Sagada, Cubao, Bulacan, an organizer…"
              className="min-h-12 pl-10"
            />
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p aria-live="polite" className="text-sm text-ink-2">
              {db ? (
                <>
                  <span className="font-mono tabular font-semibold text-ink">{results.length}</span>{" "}
                  {results.length === 1 ? "trip" : "trips"}
                  {results.length !== all.length ? ` of ${all.length}` : ""}
                </>
              ) : (
                <span className="sr-only">Loading trips</span>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
                <Icon name="sliders" size={18} />
                Filters
                {n > 0 ? (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-harbor px-1 font-mono text-xs text-white">
                    {n}
                    <span className="sr-only"> active</span>
                  </span>
                ) : null}
              </Button>
              <CompareModeButton />
              <label htmlFor="trip-sort" className="sr-only">
                Sort trips
              </label>
              <Select id="trip-sort" value={f.sort} onChange={(e) => set({ sort: e.target.value as Sort })} className="min-h-11 w-auto py-1.5 pointer-fine:min-h-9">
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-4">
            {!db ? (
              <Loading label="Loading trips">
                <div className="trip-grid">
                  {Array.from({ length: 6 }, (_, i) => (
                    <TripCardSkeleton key={i} />
                  ))}
                </div>
              </Loading>
            ) : results.length === 0 ? (
              <EmptyState
                icon="search"
                title={all.length === 0 ? "No trips are open right now" : "No trips match"}
                action={
                  all.length > 0 ? (
                    <Button variant="secondary" onClick={() => setF({ ...EMPTY })}>
                      Clear search and filters
                    </Button>
                  ) : null
                }
              >
                <p>
                  {all.length === 0
                    ? "Organizers publish new departures often. Check back soon."
                    : "Try another destination, a wider price range, or any month."}
                </p>
              </EmptyState>
            ) : (
              <>
                {groups.open.length > 0 ? <TripList trips={groups.open} /> : null}
                {groups.full.length > 0 ? (
                  <section aria-labelledby="full-trips" className={groups.open.length > 0 ? "mt-8" : undefined}>
                    <h2 id="full-trips" className="mb-3 font-mono text-sm font-semibold uppercase tracking-wider text-ink-3">
                      Full trips · <span className="tabular">{groups.full.length}</span>
                    </h2>
                    <TripList trips={groups.full} />
                  </section>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      <CompareTray />

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filters"
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button variant="quiet" onClick={clearFilters} disabled={n === 0}>
              Clear all
            </Button>
            <Button variant="primary" onClick={() => setSheetOpen(false)}>
              Show {results.length} {results.length === 1 ? "trip" : "trips"}
            </Button>
          </div>
        }
      >
        {filterFields("sheet")}
      </Sheet>
    </>
  );
}
