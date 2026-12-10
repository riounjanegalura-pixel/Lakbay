"use client";

import Link from "next/link";
import { useOpenPlaces } from "@/components/home/places";
import { cx } from "@/components/ui/cx";
import { ILLUSTRATIVE_NOTE } from "./nav";
import { Wordmark } from "./wordmark";

const COLUMNS = [
  {
    title: "Travelers",
    links: [
      ["Browse trips", "/trips"],
      ["How booking works", "/#how"],
      ["Help", "/help"],
    ],
  },
  {
    title: "Account",
    links: [
      ["Sign in", "/login"],
      ["Sign up", "/signup"],
      ["For organizers", "/signup"],
    ],
  },
] as const;

const quietLink = "text-card no-underline underline-offset-4 hover:underline";

/**
 * The signed-out footer: a torn ticket end on ink (navy) across the whole page (dashed tear line,
 * a notch at each edge), the destinations with open trips as a route, the link columns, then the
 * sample-data and money lines. `overflow-x-clip` keeps the right notch from scrolling the page.
 */
export function PublicFooter() {
  const places = useOpenPlaces();
  const notch = "absolute -top-[11px] size-5 rounded-full bg-paper";
  return (
    <footer className="app-footer public-only relative mt-4 overflow-x-clip border-t-2 border-dashed border-line-3 bg-ink px-4 text-card [--focus-ring:var(--color-card)] [--logo-fill:var(--color-line-3)] [--wordmark-ink:var(--color-card)] sm:px-6 md:px-8 xl:px-12">
      <span aria-hidden="true" className={cx(notch, "-left-2.5")} />
      <span aria-hidden="true" className={cx(notch, "-right-2.5")} />
      <div className="page-col @container">
        {places.length > 0 ? (
          <ul aria-label="Destinations with open trips" className="flex flex-wrap items-center gap-x-5 border-b border-ink-2 px-1 -mx-1 overflow-x-clip pt-8 pb-6 @xl:gap-x-16">
            {places.map((p) => (
              <li
                key={p}
                // Each connector hangs left of its stop, in the gap; at the start of a wrapped line it falls outside the list and is clipped.
                className="relative flex min-w-0 items-center @xl:[&+li]:before:absolute @xl:[&+li]:before:right-[calc(100%+0.75rem)] @xl:[&+li]:before:w-10 @xl:[&+li]:before:border-t-4 @xl:[&+li]:before:border-dotted @xl:[&+li]:before:border-line-3 @xl:[&+li]:before:content-['']"
              >
                <Link
                  href={`/trips?q=${encodeURIComponent(p)}`}
                  className={cx(quietLink, "inline-flex min-h-11 items-center font-display text-[1.375rem] font-extrabold leading-tight tracking-tight @xl:text-[1.75rem]")}
                >
                  {p}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="grid grid-cols-2 gap-6 py-6 @xl:grid-cols-[2fr_1fr_1fr]">
          <div className="col-span-2 @xl:col-span-1">
            <Wordmark href="/" />
            <p className="mt-1 max-w-[32ch] text-[0.9375rem] text-line">Group trips from local organizers, all in one place.</p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="font-sans text-sm font-bold text-line">{col.title}</h2>
              <ul className="mt-1">
                {col.links.map(([label, href]) => (
                  <li key={label}>
                    <Link href={href} className={cx(quietLink, "inline-flex min-h-9 items-center text-[0.9375rem] pointer-coarse:min-h-11 pointer-coarse:min-w-11")}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="space-y-1 border-t border-ink-2 py-4 text-[0.8125rem] text-line-2">
          <p>Lakbay holds your payment and releases it to the organizer later. Capstone demo: the prices shown are never charged.</p>
          <p>{ILLUSTRATIVE_NOTE}</p>
        </div>
      </div>
    </footer>
  );
}
