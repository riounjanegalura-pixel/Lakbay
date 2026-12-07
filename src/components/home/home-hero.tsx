import { HeroMap } from "./hero-map";
import { HeroMapPoster } from "./hero-map-poster";
import { HomeSearch } from "./home-search";
import { Parallax } from "./scroll-motion";

/**
 * Self-contained hero: the big promise, one honest subline, then the search ticket across the
 * full width. From 1024px the paper map sits beside the words; under 1024px it is left out so
 * the search and the trips come first on a phone (display: none, so the 3D scene is never
 * requested there). The map is decorative (aria-hidden, nothing focusable), so it changes
 * neither the reading order nor the Tab order.
 */
export function HomeHero() {
  return (
    <section aria-labelledby="home-title" className="@container relative isolate pt-2 pb-12 md:pt-8 md:pb-16 min-[120rem]:pt-12 min-[120rem]:pb-20">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-center lg:gap-12 min-[90rem]:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] min-[90rem]:gap-16 min-[120rem]:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
        <div>
          {/* Phones 42px, from 640px 56px; from 1024px it grows with the hero's width up to 76px (max/min 1.36). */}
          <h1
            id="home-title"
            className="max-w-[15ch] text-4xl font-extrabold leading-[1.02] tracking-[-0.035em] sm:text-5xl lg:text-[clamp(3.5rem,1.75rem+3.2cqi,4.75rem)]"
          >
            Find a group trip. Know exactly what you owe.
          </h1>
          {/* One sentence on phones so the search ticket starts on the first screen (360x740). */}
          <p className="mt-4 max-w-[52ch] text-lg text-ink-2 md:mt-5 min-[90rem]:text-xl">
            Group trips from local organizers, all in one place. Compare them and request a slot.
          </p>
          <p className="mt-2 max-w-[52ch] text-sm text-ink-3 md:mt-3 md:text-base">
            <strong className="font-semibold text-ink">You pay Lakbay.</strong> We pay the organizer after the
            full-payment date and your refund window have both passed.
          </p>
        </div>
        {/* Parallax: as the hero scrolls away the map rises a little faster than the words, away from the search ticket (desktop only, off for reduced motion). */}
        <Parallax distance={-56} className="hidden lg:block">
          <HeroMap>
            <HeroMapPoster />
          </HeroMap>
        </Parallax>
      </div>
      <HomeSearch />
    </section>
  );
}
