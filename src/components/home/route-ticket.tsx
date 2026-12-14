"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MotionValue } from "motion/react";
import { BOOKING_STEPS } from "./booking-steps";
import { afterLoadAndIdle, hasWebGL, SceneBoundary, skipReason } from "./scene-gate";

/** The three.js part: its own chunk, client only, requested only when the frame is about to be seen. */
const RouteTicketScene = dynamic(() => import("./route-ticket-scene").then((m) => m.RouteTicketScene), {
  ssr: false,
  loading: () => null,
});

/** Short words under the stops: the same ones the booking progress shows on a phone. */
const SHORT = ["Book", "Pay", "Verify", "Confirmed"] as const;

type Status = "poster" | "loading" | "live" | "off" | "failed";

type Props = {
  /** Scroll progress through the pinned journey (0 to 1). Without it, the strip's place on screen drives the ticket. */
  progress?: MotionValue<number>;
  /** The stop reached, for when the scene is not drawing (the HTML stops then follow it). Defaults to stop 1. */
  reached?: number;
  /** Told once when the scene will not run here (reduced motion, no WebGL, weak device...), with the reason. */
  onOff?: (reason: string) => void;
};

/**
 * "How booking works" as a strip: a ticket waiting at stop 1 of four. Its size comes from CSS
 * alone (.route-ticket), so nothing shifts when the scene arrives. The poster (a ticket drawn in
 * HTML at stop 1) is always rendered; over it, the 3D scene makes the ticket hop from stop to stop
 * as the strip scrolls up the screen, or as the pinned journey is scrolled through. The stops and
 * their words are HTML on top of both, and the scene marks the ones the ticket has reached.
 * Decorative: aria-hidden, nothing focusable; the numbered list beside it says the same in words.
 *
 * The scene is skipped (poster only) for reduced motion, no WebGL, weak devices or slow networks,
 * and is dropped if it throws or loses its WebGL context. It is mounted only while the strip is
 * within half a screen of the viewport and unmounted (its WebGL context released) when it leaves,
 * so the landing page holds at most one live canvas at a time (the hero map does the same).
 */
export function RouteTicket({ progress, reached = 0, onOff }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<Status>("poster");
  const [reason, setReason] = useState("");
  const onOffRef = useRef(onOff);
  useEffect(() => {
    onOffRef.current = onOff;
  });

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const off = (why: string) => {
      setReason(why);
      setStatus("off");
      onOffRef.current?.(why);
    };
    const early = skipReason();
    if (early) {
      off(early);
      return;
    }
    let observer: IntersectionObserver | undefined;
    const cancelIdle = afterLoadAndIdle(() => {
      if (!hasWebGL()) {
        off("no-webgl");
        return;
      }
      // Mount a little before it scrolls in, so the scene is ready when the strip is seen;
      // unmount once it is well out of view.
      observer = new IntersectionObserver(
        ([e]) => {
          setFrame(el);
          setStatus((s) => (s === "off" || s === "failed" ? s : e.isIntersecting ? (s === "live" ? s : "loading") : "poster"));
        },
        { rootMargin: "50% 0px" },
      );
      observer.observe(el);
    });

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionPref = () => {
      if (mq.matches) off("reduced-motion");
    };
    mq.addEventListener("change", onMotionPref);
    return () => {
      cancelIdle();
      observer?.disconnect();
      mq.removeEventListener("change", onMotionPref);
    };
  }, []);

  // While the scene is not drawing, the HTML stops show the reached stop themselves.
  useEffect(() => {
    if (status === "live") return;
    frameRef.current?.querySelectorAll<HTMLElement>(".rt-stop").forEach((s, i) => {
      s.toggleAttribute("data-reached", i <= reached);
    });
  }, [status, reached]);

  const running = frame && (status === "loading" || status === "live");

  return (
    <div ref={frameRef} className="route-ticket" data-scene={status} data-scene-reason={reason || undefined} aria-hidden="true">
      <div className="rt-poster">
        <span className="rt-line" />
        <span className="rt-ticket">
          <span className="rt-stub">
            <span className="rt-bar rt-bar-title" />
            <span className="rt-bar rt-bar-date" />
          </span>
          <span className="rt-bar rt-bar-a" />
          <span className="rt-bar rt-bar-b" />
          <span className="rt-bar rt-bar-c" />
        </span>
      </div>
      {running ? (
        <SceneBoundary onError={() => setStatus("failed")}>
          <RouteTicketScene
            frame={frame}
            progress={progress}
            onReady={() => setStatus((s) => (s === "loading" ? "live" : s))}
            onLost={() => setStatus("failed")}
          />
        </SceneBoundary>
      ) : null}
      {BOOKING_STEPS.map((s, i) => (
        <span key={s.title} className="rt-stop" data-reached={i === 0 ? "" : undefined} style={{ "--i": i, "--last": BOOKING_STEPS.length - 1 } as CSSProperties}>
          <span className="rt-dot">{i + 1}</span>
          <span className="rt-word">{SHORT[i]}</span>
        </span>
      ))}
    </div>
  );
}
