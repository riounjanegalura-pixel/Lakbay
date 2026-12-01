import { HeroMap } from "./hero-map";
import { HeroMapPoster } from "./hero-map-poster";
import { HomeSearch } from "./home-search";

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
          <p className="mt-5 max-w-[52ch] text-lg text-ink-2 min-[90rem]:text-xl">
            Group trips from local organizers around the Philippines, gathered so you can compare them, request a
            slot, and see what you have paid without chasing anyone.
          </p>
          <p className="mt-3 max-w-[52ch] text-ink-3">
            <strong className="font-semibold text-ink">Lakbay never handles money.</strong> You pay the organizer
            directly; the payment record is one you both see.
          </p>
        </div>
        <div className="hidden lg:block">
          <HeroMap>
            <HeroMapPoster />
          </HeroMap>
        </div>
      </div>
      <HomeSearch />
    </section>
  );
}
