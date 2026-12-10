"use client";

import Link from "next/link";
import { CountHeading } from "@/components/ui/count-heading";
import { organizerReviews } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { RATING_WORDS, ReviewQuote, Stars } from "@/components/ui/rating";
import { EmptyState } from "@/components/ui/surface";
import { shortName } from "@/components/account/session";
import { Pager } from "@/components/ui/pager";
import { usePaged } from "@/lib/list";
import { OrganizerScreen, PageHead, type OrgCtx } from "./kit";

/**
 * What joiners said after their trips. The summary leads with the average in
 * numbers and words, then the spread as labelled rows (number, word, count,
 * a bar for shape only). Reviews show first name + last initial, as everywhere.
 */
export function OrganizerReviews() {
  return <OrganizerScreen title="Reviews">{(ctx) => <Reviews ctx={ctx} />}</OrganizerScreen>;
}

function Reviews({ ctx }: { ctx: OrgCtx }) {
  const rows = organizerReviews(ctx.db, ctx.user.id);
  const count = rows.length;
  const paged = usePaged(rows, 6);

  if (count === 0)
    return (
      <>
        <PageHead title="Reviews">What joiners say after their trips. It shows on your public page.</PageHead>
        <EmptyState
          icon="star"
          title="No reviews yet"
          action={
            <ButtonLink href={`/organizers/${ctx.user.id}`} variant="secondary">
              See your public page
            </ButtonLink>
          }
        >
          <p>Joiners can review a trip once it has ended and their booking is completed. You get a notification for each one.</p>
        </EmptyState>
      </>
    );

  const avg = rows.reduce((n, r) => n + r.review.rating, 0) / count;
  const avg1 = Math.round(avg * 10) / 10;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: rows.filter((r) => r.review.rating === n).length }));
  const max = Math.max(...dist.map((d) => d.c));

  return (
    <>
      <PageHead title="Reviews">
        What joiners say after their trips. It shows on your{" "}
        <Link href={`/organizers/${ctx.user.id}`} className="font-semibold text-harbor-ink underline">
          public page
        </Link>
        .
      </PageHead>

      <div className="grid gap-5 lg:gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <section aria-labelledby="rsum-h" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5 lg:sticky lg:top-6">
          <h2 id="rsum-h" className="text-sm font-semibold text-ink-3">
            Average rating
          </h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-4xl font-semibold leading-none tabular">{avg1.toFixed(1)}</span>
            <span className="text-ink-2">
              of 5 · <span className="font-semibold text-ink">{RATING_WORDS[Math.max(0, Math.round(avg) - 1)]}</span>
            </span>
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-ink-2">
            <Stars value={avg} size={18} />
            <span>
              From <span className="font-mono tabular">{count}</span> {count === 1 ? "review" : "reviews"}
            </span>
          </p>

          <h3 className="sr-only">How the ratings spread</h3>
          <ul className="mt-3 space-y-1 border-t border-line pt-3">
            {dist.map((d) => (
              <li key={d.n} className="grid grid-cols-[5.75rem_minmax(0,1fr)_2rem] items-center gap-2 text-sm">
                <span>
                  <span className="font-mono font-semibold tabular">{d.n}</span> <span className="text-ink-2">{RATING_WORDS[d.n - 1]}</span>
                </span>
                <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-harbor" style={{ width: max ? `${(d.c / max) * 100}%` : 0 }} />
                </span>
                <span className="text-right font-mono tabular text-ink-2">
                  {d.c}
                  <span className="sr-only"> {d.c === 1 ? "review" : "reviews"}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="rlist-h">
          <CountHeading id="rlist-h" count={count} className="mb-3">
            All reviews
          </CountHeading>
          <ul className="space-y-3">
            {paged.shown.map((r) => (
              <li key={r.review.id}>
                <ReviewQuote
                  review={r.review}
                  author={shortName(r.traveler.name)}
                  trip={r.trip?.c.name}
                />
              </li>
            ))}
          </ul>
          <Pager page={paged.page} pages={paged.pages} total={paged.total} pageSize={6} noun="reviews" onPage={paged.setPage} />
        </section>
      </div>
    </>
  );
}
