"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useInView, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";

/**
 * Small scroll-linked pieces for the landing page, built on Motion's hooks (useScroll, useSpring,
 * useTransform, useInView). Motion values are written straight to the element's transform from
 * their change subscription: no React render per scroll frame, and no Motion component or
 * animation features in the bundle.
 */

/** Write `value` to `ref`'s style whenever it changes (and once now). */
function useStyleFrom<T extends HTMLElement>(ref: RefObject<T | null>, value: MotionValue<number>, write: (el: T, v: number) => void) {
  const writeRef = useRef(write);
  useEffect(() => {
    writeRef.current = write;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = (v: number) => writeRef.current(el, v);
    apply(value.get());
    return value.on("change", apply);
  }, [ref, value]);
}

/**
 * Reveal on first scroll into view. Spread the result on the element: "self" reveals the element,
 * "kids" reveals its direct children one after another (CSS: [data-reveal] in globals.css, from
 * scale 0.95 and opacity 0, ease-out, 70ms apart). Once only. With reduced motion the CSS keeps
 * only a short fade.
 */
export function useReveal<T extends Element>(mode: "self" | "kids" = "self") {
  const ref = useRef<T>(null);
  const shown = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });
  return { ref, "data-reveal": mode, "data-shown": shown ? "" : undefined } as const;
}

/**
 * A layer that drifts as its section scrolls past: `distance` px over the time the section takes
 * to leave the top of the screen (negative = moves up faster than the page). Off for reduced motion.
 */
export function Parallax({ distance, className, children }: { distance: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : distance]);
  useStyleFrom(ref, y, (el, v) => {
    el.style.transform = v ? `translate3d(0, ${v.toFixed(1)}px, 0)` : "";
  });
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Thin harbor bar under the DEMO strip that fills as the page is read. Decorative. */
export function ScrollProgressBar() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const eased = useSpring(scrollYProgress, { stiffness: 260, damping: 40, restDelta: 0.001 });
  useStyleFrom(ref, reduce ? scrollYProgress : eased, (el, v) => {
    el.style.transform = `scaleX(${v.toFixed(4)})`;
  });
  return <div ref={ref} aria-hidden="true" className="scroll-progress" />;
}
