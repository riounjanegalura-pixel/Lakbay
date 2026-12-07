"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useInView, useReducedMotion } from "motion/react";

/** How long each photo rests before the next one slides in. */
const DWELL_MS = 4500;

/**
 * The trip's photos as a gallery on the trip page. Native scroll with mandatory snap, so a swipe
 * lands on a photo. While nobody touches it, it advances every few seconds, but only on screen,
 * with the tab visible and motion welcome. It stops for good once the visitor swipes, scrolls or
 * presses a button, and pauses on hover or focus. One photo shows alone, with no dots or arrows.
 */
export function TripGallery({ photos, name }: { photos: string[]; name: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const reduce = useReducedMotion();
  const inView = useInView(rootRef, { amount: 0.5 });
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userTookOver, setUserTookOver] = useState(false);
  const many = photos.length > 1;

  const goTo = (i: number) => {
    const track = trackRef.current;
    if (!track) return;
    const n = (i + photos.length) % photos.length;
    track.scrollTo({ left: n * track.clientWidth, behavior: reduce ? "auto" : "smooth" });
  };

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !many) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      setCurrent(Math.min(photos.length - 1, Math.max(0, Math.round(track.scrollLeft / Math.max(1, track.clientWidth)))));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [many, photos.length]);

  const playing = many && !reduce && inView && !hover && !focused && !userTookOver;
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (!document.hidden) goTo(current + 1);
    }, DWELL_MS);
    return () => window.clearInterval(id);
    // goTo reads refs only; re-arm when the current photo or the play state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, current]);

  if (photos.length === 0) return null;
  const takeOver = () => setUserTookOver(true);

  return (
    <section
      aria-label={`${name}, photos`}
      ref={rootRef}
      className="mt-4"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <ul
        ref={trackRef}
        className="gcar-track"
        tabIndex={many ? 0 : undefined}
        aria-roledescription={many ? "carousel" : undefined}
        onPointerDown={takeOver}
        onWheel={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && takeOver()}
        onTouchStart={takeOver}
      >
        {photos.map((src, i) => (
          <li key={src.slice(-40) + i} className="gcar-slide" aria-roledescription={many ? "slide" : undefined} aria-label={many ? `${i + 1} of ${photos.length}` : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL or link the organizer chose */}
            <img src={src} alt={`${name}, photo ${i + 1} of ${photos.length}`} width={900} height={600} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
          </li>
        ))}
      </ul>
      {many ? (
        <div className="mt-3 flex items-center justify-between gap-4">
          <div className="qcar-dots" aria-hidden="true">
            {photos.map((src, i) => (
              <span key={src.slice(-40) + i} data-on={i === current ? "" : undefined} />
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary qcar-btn" aria-label="Previous photo" onClick={() => { takeOver(); goTo(current - 1); }}>
              <ChevronLeft aria-hidden="true" className="size-5" />
            </button>
            <button type="button" className="btn btn-secondary qcar-btn" aria-label="Next photo" onClick={() => { takeOver(); goTo(current + 1); }}>
              <ChevronRight aria-hidden="true" className="size-5" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
