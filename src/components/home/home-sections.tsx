"use client";

import Link from "next/link";
import { currentUser, useDb } from "@/lib/db/repo";
import { MAX_COMPARE } from "@/components/compare/compare-store";
import { QuestionsCarousel, type Ask } from "./questions-carousel";
import { useReveal } from "./scroll-motion";

/**
 * The comments every joiner has typed under a trip post, each answered by something
 * Lakbay does today. Keep every answer true to the rules: no organizer approval, and a booking takes its slots
 * only once paid (24 hours to pay); down payment + balance only (no installments); Lakbay holds every payment (recorded only)
 * and PayMongo confirms it; refunds go organizer then Lakbay; a trip moved for too few joiners
 * offers cash or Lakbay credit; no walk-ins.
 */
const ASKS: Ask[] = [
  {
    ask: "Available pa po?",
    answer: "Every trip shows how many slots are left. Book and pay within 24 hours: your slots are yours once your payment is in. There is no approval to wait for.",
  },
  {
    ask: "Pa-PM po ng itinerary.",
    answer: "The day-by-day plan, inclusions and meeting point are on the trip page. You can message the organizer from there too.",
  },
  {
    ask: "Alin po mas sulit?",
    answer: `Add up to ${MAX_COMPARE} trips to Compare to see price, down payment, days, inclusions and slots side by side.`,
  },
  {
    ask: "Na-receive niyo na po bayad ko?",
    answer: "You pay Lakbay with GCash or a QR code and your booking confirms by itself, with no approval to wait for.",
  },
  {
    ask: "Refundable po ba?",
    answer:
      "It depends on the trip's refund terms, which you see before you book. If you cancel inside the refund window, you get what you paid minus the processing fee (10% unless the trip says otherwise), as a cash refund to your GCash or as Lakbay credit at once, your choice. Credit is usable on any trip for 365 days. If the organizer or Lakbay cancels, or you decline new dates, everything paid comes back as cash or credit, your choice.",
  },
  {
    ask: "Pwede po walk-in?",
    answer: "No. Every seat is requested and paid for through Lakbay before the trip.",
  },
];

/**
 * Full-bleed card band: the joiner's questions (Filipino, as typed) and what the app does about
 * each, as a swipeable carousel of comment cards that drifts on by itself (questions-carousel.tsx).
 */
export function JoinerQuestions() {
  const head = useReveal<HTMLDivElement>();
  return (
    <section aria-labelledby="why-title" className="bleed-ruled py-14 md:py-20 min-[120rem]:py-24">
      <div {...head} className="mb-8 grid items-end gap-x-16 gap-y-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <h2 id="why-title" className="max-w-[18ch] text-3xl font-bold tracking-[-0.03em] sm:text-4xl xl:text-5xl">
          Joining a trip shouldn&rsquo;t take five group chats.
        </h2>
        <p className="max-w-[40ch] text-ink-2">
          People leave the same questions under every trip post. Here is how Lakbay answers each one.
        </p>
      </div>
      <QuestionsCarousel items={ASKS} />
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
  const reveal = useReveal<HTMLDivElement>();
  if (user) return null;
  return (
    <section aria-labelledby="org-title" className="bleed band-harbor mt-4 py-14 md:py-20 min-[120rem]:py-24">
      <div {...reveal} className="grid items-end gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <div>
          <h2 id="org-title" className="max-w-[17ch] text-3xl font-bold tracking-[-0.03em] sm:text-4xl xl:text-5xl">
            Organizing trips? Post a package once, fill slots from one inbox.
          </h2>
          <p className="mt-5 max-w-[56ch] text-lg text-harbor-wash">
            Joiners compare your trips and send requests, and you answer them from one queue. Lakbay collects each
            payment through PayMongo. Each booking is paid out to you once, after the full-payment date and the
            refund window, less a 10% platform fee.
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
