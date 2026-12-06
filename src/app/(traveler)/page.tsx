import type { CSSProperties } from "react";
import { CompareTray } from "@/components/compare/compare-picker";
import { HomeHero } from "@/components/home/home-hero";
import { JoinerQuestions, OrganizerBand } from "@/components/home/home-sections";
import { UpcomingTrips } from "@/components/home/upcoming-trips";
import { HomeSignedIn } from "@/components/home/your-trips";

/** Same five steps, same words, as the progress indicator on every booking screen. */
const STEPS = [
  { title: "Request", body: "Name who's going. Your slots are held for 24 hours while the organizer answers." },
  { title: "Organizer approves", body: "You then see exactly what to pay first." },
  { title: "Pay and upload receipt", body: "Send GCash or a bank transfer to Lakbay, then upload the receipt within 24 hours." },
  { title: "Lakbay verifies", body: "We check the receipt against what arrived." },
  { title: "Confirmed", body: "Your seat is yours. A balance, if any, is due before departure." },
];

/**
 * Two faces, switched by `html[data-auth]` before first paint (`.public-only` / `.app-only`), so
 * neither flashes:
 * - Signed out: hero + search ticket, trips with slots left, the joiner's questions (card band),
 *   how booking works (#how, linked from the top bar), the organizer band (harbor). One orange
 *   action: the search button.
 * - Signed in: "Your trips" (the next-up booking holds the orange when one needs the traveler,
 *   else the search does), the search, trips with slots left (minus ones already booked), how
 *   booking works.
 */
export default function HomePage() {
  return (
    <>
      <div className="public-only">
        <HomeHero />
      </div>
      <div className="app-only">
        <HomeSignedIn />
      </div>
      <UpcomingTrips />
      {/* The band carries its own padding; the margin is the gap "How booking works" had after the trips. */}
      <div className="public-only mb-14 md:mb-20">
        <JoinerQuestions />
      </div>
      <section aria-labelledby="how" className="pb-14 md:pb-20 min-[120rem]:pb-24">
        <h2 id="how" className="scroll-mt-6 text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
          How booking works
        </h2>
        <p className="mt-2 max-w-[60ch] text-ink-2">Lakbay holds each payment and releases it to the organizer later. It keeps the trail of who paid what and when.</p>
        {/* Each step reveals as it scrolls in (CSS scroll-driven, see .route-step); without support or with reduced motion it is simply there. */}
        {/* Two columns from 640px, three from 1024px, all five in one row from 1280px (each step at least ~11rem wide). */}
        <ol className="mt-8 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 min-[120rem]:gap-x-10">
          {STEPS.map((s, i) => (
            <li key={s.title} className="route-step" style={{ "--i": i } as CSSProperties}>
              <p className="font-mono text-sm font-semibold text-harbor tabular">Step {i + 1}</p>
              <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
              <p className="mt-1 text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>
      <div className="public-only">
        <OrganizerBand />
      </div>
      <CompareTray />
    </>
  );
}
