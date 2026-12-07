"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { balanceDueFor, nowOf, tripView, useDb, type TripView } from "@/lib/db/repo";
import { formatDate, formatDateRange, formatTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Loading, Money, Skeleton } from "@/components/ui/surface";
import { RatingLine, hasDownPayment, splitDestination } from "@/components/trips/trip-meta";
import { MAX_COMPARE, compare, compareMode } from "./compare-store";
import { compareHref } from "./compare-picker";
import { coverOf } from "@/lib/photos";

type Best = "low" | "high";

interface Attr {
  key: string;
  label: string;
  /** A comparable number, for marking the best value. */
  num?: (t: TripView) => number | null;
  best?: Best;
  bestLabel?: string;
  /** Long rows, folded behind "Show details". */
  detail?: boolean;
  /** Text identity, for "Same for all". */
  same?: (t: TripView) => string;
  render: (t: TripView) => ReactNode;
}

const nights = (d: number) => Math.max(0, d - 1);

function groups(): { title: string; attrs: Attr[] }[] {
  return [
    {
      title: "Price",
      attrs: [
        {
          key: "price",
          label: "Price per joiner",
          num: (t) => t.c.pricePerSeat,
          best: "low",
          bestLabel: "Lowest",
          render: (t) => <Money amount={t.c.pricePerSeat} className="text-lg font-semibold" />,
        },
        {
          key: "perday",
          label: "Price per day",
          render: (t) => <Money amount={t.pricePerDay} />,
        },
        {
          key: "down",
          label: "Down payment",
          render: (t) =>
            hasDownPayment(t.c) ? (
              <span>
                <Money amount={t.c.downPaymentPerSeat} /> <span className="text-sm text-ink-3">per joiner</span>
              </span>
            ) : (
              <span className="text-ink-2">Pay in full only</span>
            ),
        },
        {
          key: "balance",
          label: "Balance due",
          render: (t) =>
            hasDownPayment(t.c) ? (
              <span>
                <Money amount={t.c.pricePerSeat - t.c.downPaymentPerSeat} />{" "}
                <span className="text-sm text-ink-3">
                  by <span className="font-mono tabular">{formatDate(balanceDueFor(t.c), { month: "short", day: "numeric" })}</span>
                </span>
              </span>
            ) : (
              <span className="text-ink-2">No balance</span>
            ),
        },
      ],
    },
    {
      title: "When and how many",
      attrs: [
        {
          key: "dates",
          label: "Dates",
          render: (t) => <span className="font-mono text-[0.9375rem] tabular [overflow-wrap:normal] max-[26rem]:text-sm">{formatDateRange(t.c.startDate, t.c.endDate)}</span>,
        },
        {
          key: "duration",
          label: "Duration",
          render: (t) => (
            <span>
              {t.days} {t.days === 1 ? "day" : "days"}, {nights(t.days)} {nights(t.days) === 1 ? "night" : "nights"}
            </span>
          ),
        },
        {
          key: "slots",
          label: "Slots left",
          render: (t) =>
            t.isFull ? (
              <Chip tone="neutral" icon="ban">
                Full
              </Chip>
            ) : (
              <span>
                <span className="font-mono font-semibold tabular">{t.slotsLeft}</span>{" "}
                <span className="text-sm text-ink-3">of {t.c.totalSlots}</span>
              </span>
            ),
        },
        {
          key: "meet",
          label: "Meeting point",
          same: (t) => `${t.c.meetingPoint}|${t.c.callTime ?? ""}`,
          render: (t) => (
            <span className="text-[0.9375rem]">
              {t.c.meetingPoint}
              {t.c.callTime ? <span className="block text-ink-3">Call time {formatTime(t.c.callTime)}</span> : null}
            </span>
          ),
        },
      ],
    },
    {
      title: "What you get",
      attrs: [
        {
          key: "itinerary",
          detail: true,
          label: "Itinerary",
          render: (t) => (
            <ol className="space-y-1.5 text-[0.9375rem] leading-snug">
              {t.c.itinerary.map((d, i) => (
                <li key={i}>
                  <span className="font-mono text-xs font-semibold text-harbor tabular">Day {i + 1}</span>
                  <span className="block">{d.title}</span>
                </li>
              ))}
            </ol>
          ),
        },
        {
          key: "incl",
          detail: true,
          label: "Included",
          same: (t) => t.c.inclusions.join("|"),
          render: (t) => (
            <ul className="space-y-1 text-[0.9375rem] leading-snug">
              {t.c.inclusions.map((x) => (
                <li key={x} className="flex gap-1.5">
                  <Icon name="check" size={16} className="mt-0.5 text-ok" />
                  <span className="min-w-0">{x}</span>
                </li>
              ))}
            </ul>
          ),
        },
        {
          key: "excl",
          detail: true,
          label: "Not included",
          same: (t) => t.c.exclusions.join("|"),
          render: (t) =>
            t.c.exclusions.length ? (
              <ul className="space-y-1 text-[0.9375rem] leading-snug">
                {t.c.exclusions.map((x) => (
                  <li key={x} className="flex gap-1.5">
                    <Icon name="x" size={16} className="mt-0.5 text-ink-3" />
                    <span className="min-w-0">{x}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-ink-2">None listed</span>
            ),
        },
      ],
    },
    {
      title: "Organizer and policy",
      attrs: [
        {
          key: "org",
          label: "Organizer",
          num: (t) => t.rating,
          best: "high",
          bestLabel: "Top rated",
          render: (t) => (
            <span className="text-[0.9375rem]">
              <Link href={`/organizers/${t.pkg.organizerId}`} className="flex min-h-11 items-center font-semibold text-ink pointer-fine:min-h-0">
                {t.organizer.brand}
              </Link>
              <RatingLine rating={t.rating} reviewCount={t.reviewCount} className="text-sm" />
            </span>
          ),
        },
        {
          key: "refund",
          detail: true,
          label: "Refund policy",
          same: (t) => t.c.refundPolicy,
          render: (t) => <p className="text-sm leading-relaxed text-ink-2">{t.c.refundPolicy}</p>,
        },
      ],
    },
  ];
}

/** Indexes of the trips holding the best value; none when every trip ties. */
function bestOf(a: Attr, trips: TripView[]): Set<number> {
  if (!a.num || !a.best) return new Set();
  const vals = trips.map((t) => a.num!(t));
  const real = vals.filter((v): v is number => v !== null);
  if (real.length < 2 || new Set(real).size === 1) return new Set();
  const target = a.best === "low" ? Math.min(...real) : Math.max(...real);
  return new Set(vals.flatMap((v, i) => (v === target ? [i] : [])));
}

function sameForAll(a: Attr, trips: TripView[]) {
  return a.same ? new Set(trips.map(a.same)).size === 1 : false;
}

export function CompareView() {
  const db = useDb();
  const router = useRouter();
  const params = useSearchParams();
  const [hide, setHide] = useState(2);
  const [showAll, setShowAll] = useState(false);

  const raw = (params.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ids = [...new Set(raw)];
  const today = db ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(nowOf(db)) : "";
  const trips = db
    ? ids
        .map((id) => tripView(db, id))
        .filter((t): t is TripView => t !== null && t.pkg.status === "published" && t.c.startDate > today)
        .slice(0, MAX_COMPARE)
    : [];
  const key = trips.map((t) => t.pkg.id).join(",");

  // The URL is the comparison; keep the picker tray in step with it.
  useEffect(() => {
    if (key) compare.replace(key.split(","));
  }, [key]);

  if (!db) {
    return (
      <Loading label="Loading comparison">
        <Skeleton className="mb-3 h-10 w-56" />
        <Skeleton className="h-96 rounded-lg" />
      </Loading>
    );
  }

  if (trips.length < 2) {
    return (
      <>
        <BackLink />
        <EmptyState
          as="h1"
          icon="scale"
          title={trips.length === 1 ? "Pick one more trip to compare" : "Pick two or three trips to compare"}
          action={
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
          }
        >
          <p>
            {trips.length === 1
              ? `You have ${splitDestination(trips[0].c.destination).place}. Tap Compare on another trip, then come back here.`
              : "Tap Compare on two or three trips. They line up here side by side: price, dates, slots, inclusions and refund policy."}
          </p>
        </EmptyState>
      </>
    );
  }

  const n = trips.length;
  const hidden = n === 3 ? hide : -1;
  const remove = (id: string) => {
    const next = trips.map((t) => t.pkg.id).filter((x) => x !== id);
    compare.replace(next);
    setHide(2);
    router.replace(compareHref(next), { scroll: false });
  };
  const addThird = () => {
    compareMode.set(true);
    compare.replace(trips.map((t) => t.pkg.id));
    router.push("/trips");
  };
  const places = trips.map((t) => splitDestination(t.c.destination).place);
  const all = groups();

  return (
    <>
      <BackLink />
      <header className="mb-4">
        <h1 className="text-3xl font-bold md:text-4xl">Compare {n} trips</h1>
        <p className="mt-1 text-ink-2">
          {places.slice(0, -1).join(", ")} and {places[n - 1]}, line by line. Best values are marked.
        </p>
      </header>

      <div className="cmp-wrap" data-n={n} data-hide={hidden >= 0 ? hidden : undefined}>
        {n === 3 ? (
          <div className="cmp-pair mb-3">
            <label htmlFor="cmp-pair" className="mb-1 block text-sm font-semibold">
              Side by side on this screen
            </label>
            <select id="cmp-pair" className="control w-full" value={hide} onChange={(e) => setHide(Number(e.target.value))}>
              {[2, 1, 0].map((h) => {
                const pair = [0, 1, 2].filter((i) => i !== h);
                return (
                  <option key={h} value={h}>
                    {places[pair[0]]} vs {places[pair[1]]}
                  </option>
                );
              })}
            </select>
          </div>
        ) : null}

        <table className="cmp" role="table" style={{ ["--cmp-n" as string]: n }} aria-describedby="cmp-note">
          <caption className="sr-only">
            Comparing {places.join(", ")}. Each row is one detail; each column is one trip.
          </caption>
          <thead role="rowgroup">
            <tr role="row">
              <td className="cmp-corner" role="cell" />
              {trips.map((t, i) => (
                <th key={t.pkg.id} scope="col" role="columnheader" data-col={i}>
                  <TripHead trip={t} onRemove={() => remove(t.pkg.id)} />
                </th>
              ))}
            </tr>
          </thead>
          {all.map((g) => {
            const attrs = g.attrs.filter((a) => showAll || !a.detail);
            if (!attrs.length) return null;
            return (
            <tbody key={g.title} role="rowgroup">
              <tr className="cmp-group" role="row">
                <th colSpan={n + 1} scope="colgroup" role="columnheader">
                  {g.title}
                </th>
              </tr>
              {attrs.map((a) => {
                const best = bestOf(a, trips);
                const same = sameForAll(a, trips);
                return (
                  <tr key={a.key} role="row">
                    <th scope="row" role="rowheader">
                      {a.label}
                      {same ? <span className="ml-1.5 text-xs font-medium text-ink-3">· Same for all</span> : null}
                    </th>
                    {trips.map((t, i) => (
                      <td key={t.pkg.id} role="cell" data-col={i}>
                        <span className="sr-only">{places[i]}: </span>
                        {a.render(t)}
                        {best.has(i) ? (
                          <span className="cmp-best">
                            <Icon name="check" size={13} />
                            {a.bestLabel}
                          </span>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            );
          })}
          <tbody role="rowgroup">
            <tr role="row">
              <td colSpan={n + 1} role="cell" className="cmp-toggle">
                <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="btn btn-secondary btn-sm gap-1.5">
                  <Icon name="chevron-down" size={16} className={showAll ? "rotate-180" : undefined} />
                  {showAll ? "Hide details" : "Show details"}
                </button>
                {!showAll ? <span className="mt-1.5 block text-sm text-ink-3">Itinerary, inclusions and refund policy.</span> : null}
              </td>
            </tr>
          </tbody>
          <tfoot role="rowgroup">
            <tr role="row">
              <td className="cmp-corner" role="cell" />
              {trips.map((t, i) => (
                <td key={t.pkg.id} role="cell" data-col={i}>
                  <div className="flex flex-col gap-2">
                    {t.isFull ? (
                      <button type="button" disabled className="btn btn-block">
                        Full<span className="sr-only">: {places[i]} can&apos;t be requested</span>
                      </button>
                    ) : (
                      <ButtonLink href={`/trips/${t.pkg.id}/book?seats=1`} variant="primary" block className="px-2">
                        <span>
                          Request<span aria-hidden="true" className="max-[26rem]:hidden"> to join</span>
                        </span>
                        <span className="sr-only"> to join {places[i]}</span>
                      </ButtonLink>
                    )}
                    <Link href={`/trips/${t.pkg.id}`} className="inline-flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-harbor underline-offset-4 hover:underline">
                      Trip details
                      <span className="sr-only">: {places[i]}</span>
                    </Link>
                  </div>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <p id="cmp-note" className="mt-6 text-sm text-ink-3">
        Prices are per joiner. You pay nothing to request: the organizer answers within 24 hours.
        {n < MAX_COMPARE ? (
          <>
            {" "}
            <button type="button" onClick={addThird} className="font-semibold text-harbor underline-offset-4 hover:underline">
              Add a third trip
            </button>
          </>
        ) : null}
      </p>
    </>
  );
}

function TripHead({ trip, onRemove }: { trip: TripView; onRemove: () => void }) {
  const { place } = splitDestination(trip.c.destination);
  const cover = coverOf(trip.c.photos);
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" width={300} height={200} loading="lazy" decoding="async" className="mb-1.5 h-24 w-full rounded-md object-cover" />
      ) : null}
      <Link href={`/trips/${trip.pkg.id}`} className="inline-flex min-h-11 items-center font-display text-lg font-bold leading-tight tracking-[-0.02em] no-underline [overflow-wrap:anywhere] hover:underline pointer-fine:min-h-0 sm:text-xl" title={trip.c.name}>
        {place}
      </Link>
      <span className="font-mono text-xs font-normal text-ink-3 tabular">{formatDate(trip.c.startDate, { month: "short", day: "numeric" })}</span>
      <span className="line-clamp-2 text-xs font-normal text-ink-2 max-sm:hidden">{trip.c.name}</span>
      <button
        type="button"
        onClick={onRemove}
        className="-ml-1 mt-0.5 inline-flex min-h-[max(var(--target-size),1.75rem)] w-fit items-center gap-1 rounded-sm px-1 text-xs font-semibold text-ink-3 hover:text-danger"
      >
        <Icon name="x" size={14} />
        Remove<span className="sr-only"> {place}</span>
      </button>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/trips" className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
      <Icon name="chevron-left" size={18} />
      All trips
    </Link>
  );
}
