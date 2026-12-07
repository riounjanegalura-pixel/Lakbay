"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { BOOKING_STEPS } from "./booking-steps";
import { RouteTicket } from "./route-ticket";

const LAST = BOOKING_STEPS.length - 1;

/**
 * "How booking works" (#how, linked from the top bar).
 *
 * Signed out, on a capable device with motion welcome, it is a scroll story: a tall track
 * (.journey-track) with a sticky stage. Scrolling through the track scrubs one progress value
 * (Motion's useScroll) that drives the 3D ticket along the five stops (passed to the scene as a
 * motion value, read in its frame loop, so scrolling causes no React render) while the matching
 * step's words swap in beside it. React renders only when the step changes, five times a trip.
 *
 * Everywhere else it is the plain list of five steps under the strip, with no pinning: signed in,
 * reduced motion, or a weak device or slow connection (html[data-motion="lite"], set before first
 * paint), all decided by CSS so the height never jumps. If the scene cannot run once the page is
 * up (no WebGL, say), the section turns itself to the list ([data-journey="static"]).
 * CSS: .journey in globals.css. Whether it is pinned is read back from CSS (the stage is sticky).
 */
export function BookingJourney() {
  const trackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [staticOnly, setStaticOnly] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [active, setActive] = useState(0);

  // 0 to 1 while the track scrolls through the screen. The first and last few percent rest on
  // stop 1 and stop 5, so the story starts and ends on a still frame.
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ["start start", "end end"] });
  const progress = useTransform(scrollYProgress, [0.04, 0.92], [0, 1], { clamp: true });
  useMotionValueEvent(progress, "change", (p) => {
    const step = Math.min(LAST, Math.max(0, Math.round(p * LAST)));
    setActive((a) => (a === step ? a : step));
  });

  // Pinned or not is CSS's call; follow it as auth, motion preference or size change.
  useEffect(() => {
    const read = () => {
      const stage = stageRef.current;
      setPinned(!!stage && getComputedStyle(stage).position === "sticky");
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-auth", "data-motion"] });
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", read);
    window.addEventListener("resize", read, { passive: true });
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", read);
      window.removeEventListener("resize", read);
    };
  }, [staticOnly]);

  const onOff = useCallback(() => setStaticOnly(true), []);

  return (
    <section
      aria-labelledby="how"
      className="journey pb-14 md:pb-20 min-[120rem]:pb-24"
      data-journey={staticOnly ? "static" : undefined}
      data-pinned={pinned ? "" : undefined}
    >
      <div ref={trackRef} className="journey-track">
        <div ref={stageRef} className="journey-stage">
          <div className="journey-head">
            <h2 id="how" className="scroll-mt-6 text-3xl font-bold tracking-[-0.03em] sm:text-4xl">
              How booking works
            </h2>
            <p className="mt-2 max-w-[60ch] text-ink-2">
              These are the five steps your booking page shows. Lakbay keeps 10% as its platform fee and sends the rest to the organizer.
            </p>
          </div>
          <RouteTicket progress={pinned ? progress : undefined} reached={pinned ? active : 0} onOff={onOff} />
          {/* Static: each step reveals as it scrolls in (CSS scroll-driven, .route-step). Pinned: the steps share one
              place and the current one shows; all five stay in the reading order for screen readers. */}
          <ol className="journey-steps mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 min-[120rem]:gap-x-10">
            {BOOKING_STEPS.map((s, i) => (
              <li
                key={s.title}
                className="route-step"
                style={{ "--i": i } as CSSProperties}
                aria-current={pinned && i === active ? "step" : undefined}
                data-active={i === active ? "" : undefined}
              >
                <p className="font-mono text-sm font-semibold text-harbor tabular">
                  Step {i + 1}
                  <span className="journey-of"> of {BOOKING_STEPS.length}</span>
                </p>
                <h3 className="mt-1 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
