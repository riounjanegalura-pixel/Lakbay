"use client";

import { Component, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import type { HeroMapSceneProps } from "./hero-map-scene";

/**
 * The landing map's frame. It always renders the static poster (passed in as
 * server-rendered children) in a box whose size is fixed by CSS, so nothing
 * shifts when the 3D scene arrives. The scene (three.js + react-three-fiber)
 * is a separate chunk that is only requested:
 *   - on this page, after the load event and an idle period,
 *   - once the frame is in view,
 *   - when motion is welcome, WebGL exists and the device is not weak.
 * If the chunk fails or the scene throws, the poster simply stays.
 */

type Status = "poster" | "loading" | "live" | "off" | "failed";

type NetworkInformation = { saveData?: boolean; effectiveType?: string };
type NavigatorHints = Navigator & { deviceMemory?: number; connection?: NetworkInformation };

/** Why the scene should not load here, or null when it may. Cheap checks first. */
function skipReason(): string | null {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced-motion";
  const nav = navigator as NavigatorHints;
  if (nav.connection?.saveData) return "save-data";
  if (nav.connection?.effectiveType && /(^|-)(2g|3g)$/.test(nav.connection.effectiveType)) return "slow-network";
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) return "low-memory";
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) return "few-cores";
  return null;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** After the load event, then when the main thread is idle. */
function afterLoadAndIdle(run: () => void): () => void {
  let cancelled = false;
  let idleId: number | undefined;
  let timer: number | undefined;
  const idle = () => {
    if (cancelled) return;
    if (typeof window.requestIdleCallback === "function") idleId = window.requestIdleCallback(() => !cancelled && run(), { timeout: 2500 });
    else timer = window.setTimeout(() => !cancelled && run(), 300);
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
  return () => {
    cancelled = true;
    window.removeEventListener("load", idle);
    if (idleId !== undefined) window.cancelIdleCallback(idleId);
    if (timer !== undefined) window.clearTimeout(timer);
  };
}

class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function HeroMap({ children }: { children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>("poster");
  const [reason, setReason] = useState<string>("");
  const [Scene, setScene] = useState<ComponentType<HeroMapSceneProps> | null>(null);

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
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer?.disconnect();
        setStatus("loading");
        import("./hero-map-scene")
          .then((mod) => {
            if (!disposed) setScene(() => mod.HeroMapScene);
          })
          .catch(() => {
            if (!disposed) setStatus("failed");
          });
      });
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
      {Scene && status !== "failed" && status !== "off" ? (
        <SceneBoundary onError={() => setStatus("failed")}>
          <Scene onReady={() => setStatus("live")} onLost={() => setStatus("failed")} />
        </SceneBoundary>
      ) : null}
    </div>
  );
}
