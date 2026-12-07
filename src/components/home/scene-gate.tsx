"use client";

import { Component, type ReactNode } from "react";

/**
 * Shared rules for the landing page's 3D scenes (the hero map and the booking route).
 * Each scene sits over a static poster that is always rendered; these checks decide
 * whether the three.js chunk may be requested at all.
 */

type NetworkInformation = { saveData?: boolean; effectiveType?: string };
type NavigatorHints = Navigator & { deviceMemory?: number; connection?: NetworkInformation };

/** Why a scene should not load here, or null when it may. Cheap checks first. */
export function skipReason(): string | null {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced-motion";
  const nav = navigator as NavigatorHints;
  if (nav.connection?.saveData) return "save-data";
  if (nav.connection?.effectiveType && /(^|-)(2g|3g)$/.test(nav.connection.effectiveType)) return "slow-network";
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 4) return "low-memory";
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4) return "few-cores";
  return null;
}

export function hasWebGL(): boolean {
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

/** After the load event, then when the main thread is idle. Returns a cancel function. */
export function afterLoadAndIdle(run: () => void): () => void {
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

/** If a scene throws, it renders nothing and the poster underneath stays. */
export class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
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
