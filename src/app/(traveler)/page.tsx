import { BookingJourney } from "@/components/home/booking-journey";
import { HomeHero } from "@/components/home/home-hero";
import { JoinerQuestions, OrganizerBand } from "@/components/home/home-sections";
import { ScrollProgressBar } from "@/components/home/scroll-motion";
import { UpcomingTrips } from "@/components/home/upcoming-trips";
import { HomeSignedIn } from "@/components/home/your-trips";

/**
 * Two faces, switched by `html[data-auth]` before first paint (`.public-only` / `.app-only`), so
 * neither flashes:
 * - Signed out: a reading-progress bar, hero + search ticket (the map drifts on scroll), trips with
 *   slots left, the joiner's questions (a drifting card carousel), how booking works (#how, linked
 *   from the top bar) as a pinned scroll story with the 3D ticket, the organizer band (harbor).
 *   One orange action: the search button.
 * - Signed in: "Your trips" (the next-up booking holds the orange when one needs the traveler,
 *   else the search does), the search, trips with slots left (minus ones already booked), how
 *   booking works as the plain list under the hopping ticket.
 */
export default function HomePage() {
  return (
    <>
      <div className="public-only">
        <ScrollProgressBar />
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
      <BookingJourney />
      <div className="public-only">
        <OrganizerBand />
      </div>
    </>
  );
}
