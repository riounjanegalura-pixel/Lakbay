"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { HeroMapSceneProps } from "./hero-map-scene";
import { afterLoadAndIdle, hasWebGL, SceneBoundary, skipReason } from "./scene-gate";

/**
 * The landing map's frame. It always renders the static poster (passed in as
 * server-rendered children) in a box whose size is fixed by CSS, so nothing
 * shifts when the 3D scene arrives. The scene (three.js + react-three-fiber)
 * is a separate chunk that is only requested:
 *   - on this page, after the load event and an idle period,
 *   - once the frame is in view,
 *   - when motion is welcome, WebGL exists and the device is not weak.
 * If the chunk fails or the scene throws, the poster simply stays. The scene is unmounted
 * again once the frame is half a screen out of view.
 */

type Status = "poster" | "loading" | "live" | "off" | "failed";

export function HeroMap({ children }: { children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>("poster");
  const [reason, setReason] = useState<string>("");
  const [Scene, setScene] = useState<ComponentType<HeroMapSceneProps> | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const off = (why: string) => {
      setReason(why);
      setStatus("off");
    };
    const early = skipReason();
    if (early) {
      off(early);
      return;
    }

    let disposed = false;
    let observer: IntersectionObserver | undefined;
    const cancelIdle = afterLoadAndIdle(() => {
      if (!hasWebGL()) {
        off("no-webgl");
        return;
      }
      // In view: load the chunk once and mount the scene. Well out of view (the visitor has
      // scrolled on, toward the booking journey's canvas): unmount it, so its WebGL context is
      // released and the page holds one live canvas at a time. Scrolling back mounts it again.
      let requested = false;
      observer = new IntersectionObserver(
        ([e]) => {
          setNear(e.isIntersecting);
          if (!e.isIntersecting) {
            setStatus((s) => (s === "live" || s === "loading" ? "poster" : s));
            return;
          }
          setStatus((s) => (s === "off" || s === "failed" || s === "live" ? s : "loading"));
          if (requested) return;
          requested = true;
          import("./hero-map-scene")
            .then((mod) => {
              if (!disposed) setScene(() => mod.HeroMapScene);
            })
            .catch(() => {
              if (!disposed) setStatus("failed");
            });
        },
        { rootMargin: "50% 0px" },
      );
      observer.observe(frame);
    });

    // Turning on reduced motion mid-visit drops the scene and keeps the poster.
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionPref = () => {
      if (mq.matches) {
        setScene(null);
        off("reduced-motion");
      }
    };
    mq.addEventListener("change", onMotionPref);

    return () => {
      disposed = true;
      cancelIdle();
      observer?.disconnect();
      mq.removeEventListener("change", onMotionPref);
    };
  }, []);

  return (
    <div ref={frameRef} className="hero-map" data-scene={status} data-scene-reason={reason || undefined} aria-hidden="true">
      {children}
      {Scene && near && status !== "failed" && status !== "off" ? (
        <SceneBoundary onError={() => setStatus("failed")}>
          <Scene onReady={() => setStatus((s) => (s === "loading" ? "live" : s))} onLost={() => setStatus("failed")} />
        </SceneBoundary>
      ) : null}
    </div>
  );
}
