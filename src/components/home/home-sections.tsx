"use client";

import Link from "next/link";
import { currentUser, useDb } from "@/lib/db/repo";
import { MAX_COMPARE } from "@/components/compare/compare-store";

/**
 * The comments every joiner has typed under a trip post, each answered by something
 * Lakbay does today. Keep every answer true to the rules: slots are held 24 hours while a
 * request is open; down payment + balance only (no installments); Lakbay holds every payment (recorded only).
 */
const ASKS: { ask: string; answer: string }[] = [
  {
    ask: "Available pa po?",
    answer: "Slots left show on every trip. When you request, your slots are held for 24 hours while the organizer answers.",
  },
  {
    ask: "Pa-PM po ng itinerary.",
    answer: "The day-by-day plan, inclusions and meeting point are on the trip page, before you ask.",
  },
  {
    ask: "Alin po mas sulit?",
    answer: `Add up to ${MAX_COMPARE} trips to Compare and see price, down payment, days, inclusions and slots side by side.`,
  },
  {
    ask: "Sino po contact person?",
    answer: "Message the organizer from the trip page. Their announcements reach every joiner at once.",
  },
  {
    ask: "Na-receive niyo na po bayad ko?",
    answer:
      "Your down payment and balance sit on one payment record you and the organizer both see. You pay Lakbay, upload the receipt, and Lakbay marks it verified.",
  },
];

/** Full-bleed card band: the joiner's questions (Filipino, as typed) and what the app does about each. */
export function JoinerQuestions() {
  return (
    <section aria-labelledby="why-title" className="bleed-ruled py-14 md:py-20 min-[120rem]:py-24">
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <h2 id="why-title" className="max-w-[16ch] text-3xl font-bold tracking-[-0.03em] sm:text-4xl xl:text-5xl">
            Joining a trip shouldn&rsquo;t take five group chats.
          </h2>
          <p className="mt-4 max-w-[40ch] text-ink-2">
            These are the comments every joiner has typed under a trip post. Each one is answered before you need to ask.
          </p>
        </div>
        <dl className="border-b border-line">
          {ASKS.map(({ ask, answer }) => (
            <div key={ask} className="grid gap-x-8 gap-y-1.5 border-t border-line py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:py-6">
              <dt lang="fil" className="font-display text-xl font-medium leading-tight tracking-[-0.01em] text-ink-2">
                &ldquo;{ask}&rdquo;
              </dt>
              <dd className="text-ink-2">{answer}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/**
 * Dark harbor band for organizers. Its button is the light style: the page's one orange
 * stays with the search. Signed-out visitors only: the page wraps it in `.public-only`, and
 * once the store loads it renders nothing for anyone signed in.
 */
export function OrganizerBand() {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  if (user) return null;
  return (
    <section aria-labelledby="org-title" className="bleed band-harbor mt-4 py-14 md:py-20 min-[120rem]:py-24">
      <div className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <div>
          <h2 id="org-title" className="max-w-[17ch] text-3xl font-bold tracking-[-0.03em] sm:text-4xl xl:text-5xl">
            Organizing trips? Post a package once, fill slots from one inbox.
          </h2>
          <p className="mt-5 max-w-[56ch] text-lg text-harbor-wash">
            Keep your page and your regulars. Lakbay adds a listing joiners can compare, queues for requests and
            receipts, and a payment record your joiners see too, so &ldquo;paid na po&rdquo; stops being a screenshot.
          </p>
        </div>
        <div>
          <Link href="/signup" className="btn btn-light min-h-13 px-6">
            List your packages
          </Link>
        </div>
      </div>
    </section>
  );
}
