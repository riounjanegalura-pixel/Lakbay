"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useInView, useReducedMotion } from "motion/react";

export type Ask = { ask: string; answer: string };

/** How long each card rests before the next one slides in. */
const DWELL_MS = 4500;

/**
 * The joiner's questions as a swipeable strip of cards (native scroll with mandatory snap, so a
 * phone swipe feels like a carousel and nothing is custom-dragged). It advances one card every
 * 4.5s and wraps to the first, but only while it is on screen, the tab is visible and motion is
 * welcome. It stops for good once the visitor takes over (touch, drag, wheel, the buttons) and
 * pauses while hovered or while anything in it has focus. No duplicates, no loop trickery: every
 * card is real text in a list, read and tabbed in order. The track itself is focusable, so the
 * arrow keys scroll it.
 */
export function QuestionsCarousel({ items }: { items: Ask[] }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const reduce = useReducedMotion();
  const inView = useInView(rootRef, { amount: 0.4 });
  // The cards settle in one after another the first time the strip is seen (CSS [data-reveal]).
  const seen = useInView(rootRef, { once: true, margin: "0px 0px -8% 0px" });
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userTookOver, setUserTookOver] = useState(false);

  const cards = () => Array.from(trackRef.current?.children ?? []) as HTMLElement[];

  const goTo = (i: number) => {
    const track = trackRef.current;
    const list = cards();
    if (!track || list.length === 0) return;
    const n = (i + list.length) % list.length;
    track.scrollTo({ left: list[n].offsetLeft - list[0].offsetLeft, behavior: reduce ? "auto" : "smooth" });
  };

  // Which card is at the start of the strip (the dots follow it). Updates only when it changes.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;
    const read = () => {
      raf = 0;
      const list = cards();
      if (list.length === 0) return;
      const left = track.scrollLeft + list[0].offsetLeft;
      let best = 0;
      list.forEach((c, i) => {
        if (Math.abs(c.offsetLeft - left) < Math.abs(list[best].offsetLeft - left)) best = i;
      });
      // At the far end the last card may never reach the start: count it as current.
      if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) best = list.length - 1;
      setCurrent(best);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const playing = !reduce && inView && !hover && !focused && !userTookOver;

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      const track = trackRef.current;
      if (!track) return;
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      goTo(atEnd ? 0 : current + 1);
    }, DWELL_MS);
    return () => window.clearInterval(id);
    // goTo reads refs only; re-arm when the current card or the play state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, current]);

  const takeOver = () => setUserTookOver(true);

  return (
    <div
      ref={rootRef}
      className="qcar"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <ul
        ref={trackRef}
        className="qcar-track"
        tabIndex={0}
        aria-label="Questions joiners ask"
        data-reveal="kids"
        data-shown={seen ? "" : undefined}
        onPointerDown={takeOver}
        onWheel={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && takeOver()}
        onTouchStart={takeOver}
      >
        {items.map(({ ask, answer }) => (
          <li key={ask} className="qcar-card">
            {/* The comment as a joiner typed it, then Lakbay's answer under it. */}
            <p lang="fil" className="qcar-ask font-display text-xl font-medium leading-tight tracking-[-0.01em]">
              &ldquo;{ask}&rdquo;
            </p>
            <p className="mt-4 font-mono text-xs font-semibold tracking-wider text-harbor uppercase">Lakbay</p>
            <p className="mt-1 text-ink-2">{answer}</p>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-4">
        <div className="qcar-dots" aria-hidden="true">
          {items.map((it, i) => (
            <span key={it.ask} data-on={i === current ? "" : undefined} />
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-secondary qcar-btn"
            aria-label="Previous question"
            onClick={() => {
              takeOver();
              goTo(current - 1);
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            className="btn btn-secondary qcar-btn"
            aria-label="Next question"
            onClick={() => {
              takeOver();
              goTo(current + 1);
            }}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
