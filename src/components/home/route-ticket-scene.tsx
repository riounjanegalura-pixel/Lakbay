"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { MotionValue } from "motion/react";

/**
 * The booking route in 3D. Lazy chunk: only route-ticket.tsx loads it (next/dynamic, ssr: false).
 *
 * One orthographic camera looking straight at the strip, 1 unit = 1 CSS pixel, so every position is
 * read from the poster's own HTML (the stops, the ticket's box) and the first frame is the poster.
 * Then the ticket follows scroll: it rests on a stop for most of the way and hops to the next on an
 * arc, turning once around its long side so its card-stock edge shows, a little larger at the top
 * of the hop with its shadow pushed further out. A harbor line fills behind it and each stop it
 * lands on turns harbor. No idle loop: frames are drawn on demand, only while settling, the strip is
 * on screen and the tab is visible. Flat colors, no lights, no textures.
 *
 * Landing on stop 5, a harbor "confirmed" stamp (a ring and a check, all procedural) presses onto
 * the ticket: it starts larger and lighter and settles flat, the last beat of the route.
 */

export type RouteTicketSceneProps = {
  frame: HTMLElement;
  onReady: () => void;
  onLost: () => void;
  /**
   * Where the ticket is on the route, 0 (stop 1) to 1 (stop 5). Given by the pinned journey
   * (booking-journey.tsx), which scrubs it with scroll through its tall track. Read through a
   * subscription, never through React state, so scrolling renders nothing. Without it, progress
   * comes from where the strip sits on the screen.
   */
  progress?: MotionValue<number>;
};

/** The tokens in sRGB, as in landing-map.ts. */
const C = {
  card: "#fefcf7",
  wash: "#d9ebf3", // harbor-wash
  line2: "#c2b9ad",
  line3: "#8d8579",
  harbor: "#00445a",
  ink: "#122229",
} as const;

const noEvents = () => ({ enabled: false, priority: 0 });
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** A rectangle centered on 0,0 with its own radius per side (left corners, right corners). */
function plate(w: number, h: number, rl: number, rr = rl): THREE.Shape {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + rl, y);
  s.lineTo(x + w - rr, y);
  if (rr) s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr);
  if (rr) s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rl, y + h);
  if (rl) s.quadraticCurveTo(x, y + h, x, y + h - rl);
  s.lineTo(x, y + rl);
  if (rl) s.quadraticCurveTo(x, y, x + rl, y);
  return s;
}

type Pt = { x: number; y: number };

class RouteDriver {
  readonly group = new THREE.Group();
  private ticket = new THREE.Group();
  private shadow: THREE.Mesh;
  private base: THREE.Mesh;
  private fill: THREE.Mesh;
  private ticketParts: { geometries: THREE.BufferGeometry[] } = { geometries: [] };
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private mat: Record<"card" | "wash" | "line2" | "line3" | "harbor" | "shadow" | "stamp", THREE.MeshBasicMaterial>;
  private stamp = new THREE.Group();

  private stops: Pt[] = [];
  private stopEls: HTMLElement[] = [];
  private rest: Pt = { x: 0, y: 0 };
  private size = { w: 0, h: 0 };
  private builtFor = "";
  private reached = -1;

  private target = 0;
  private current = 0;
  private visible = true;
  private drawn = false;

  constructor() {
    const m = (color: string, extra: THREE.MeshBasicMaterialParameters = {}) => {
      const mat = new THREE.MeshBasicMaterial({ color, ...extra });
      this.materials.push(mat);
      return mat;
    };
    this.mat = {
      card: m(C.card),
      wash: m(C.wash),
      line2: m(C.line2),
      line3: m(C.line3),
      harbor: m(C.harbor),
      shadow: m(C.ink, { transparent: true, opacity: 0.1, depthWrite: false }),
      stamp: m(C.harbor, { transparent: true, opacity: 0, depthWrite: false }),
    };
    const unit = new THREE.PlaneGeometry(1, 1);
    this.geometries.push(unit);
    this.base = new THREE.Mesh(unit, this.mat.line2);
    this.fill = new THREE.Mesh(unit, this.mat.harbor);
    this.fill.position.z = 0.5;
    this.shadow = new THREE.Mesh(undefined, this.mat.shadow);
    this.shadow.position.z = -20;
    this.group.add(this.base, this.fill, this.shadow, this.ticket);
  }

  /** Read the poster's layout: the frame, the stops' dots and the ticket's box. */
  measure(frame: HTMLElement) {
    const f = frame.getBoundingClientRect();
    this.size = { w: f.width, h: f.height };
    const toWorld = (x: number, y: number): Pt => ({ x: x - f.left - f.width / 2, y: f.top + f.height / 2 - y });
    this.stopEls = Array.from(frame.querySelectorAll<HTMLElement>(".rt-stop"));
    this.stops = Array.from(frame.querySelectorAll<HTMLElement>(".rt-dot")).map((d) => {
      const r = d.getBoundingClientRect();
      return toWorld(r.left + r.width / 2, r.top + r.height / 2);
    });
    const t = frame.querySelector<HTMLElement>(".rt-ticket")?.getBoundingClientRect();
    if (!t || this.stops.length < 2) return;
    this.rest = toWorld(t.left + t.width / 2, t.top + t.height / 2);
    const key = `${t.width.toFixed(1)}x${t.height.toFixed(1)}`;
    if (key !== this.builtFor) {
      this.buildTicket(t.width, t.height);
      this.builtFor = key;
    }
    const first = this.stops[0];
    const last = this.stops[this.stops.length - 1];
    this.base.scale.set(last.x - first.x, 2, 1);
    this.base.position.set((first.x + last.x) / 2, first.y, 0);
  }

  /** The ticket as card stock: a 4px slab with a line-2 edge, then the stub, perforation and print on both faces. */
  private buildTicket(w: number, h: number) {
    this.ticketParts.geometries.forEach((g) => g.dispose());
    this.ticketParts.geometries = [];
    this.ticket.clear();
    const keep = <T extends THREE.BufferGeometry>(g: T) => (this.ticketParts.geometries.push(g), g);
    const depth = 4;
    const r = 5;

    const slab = keep(new THREE.ExtrudeGeometry(plate(w, h, r), { depth, bevelEnabled: false, curveSegments: 4 }));
    slab.translate(0, 0, -depth / 2);
    this.ticket.add(new THREE.Mesh(slab, [this.mat.line2, this.mat.line3]));

    const face = new THREE.Group();
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(keep(g), mat);
      mesh.position.set(x, y, z);
      face.add(mesh);
    };
    const z = depth / 2 + 0.05;
    // Card face, 1px inside the edge.
    add(new THREE.ShapeGeometry(plate(w - 2, h - 2, r - 1), 4), this.mat.card, 0, 0, z);
    // Harbor-wash stub on the left 34%.
    const stubW = w * 0.34 - 1;
    add(new THREE.ShapeGeometry(plate(stubW, h - 2, r - 1, 0), 4), this.mat.wash, -w / 2 + 1 + stubW / 2, 0, z + 0.1);
    // Perforation: a dashed line where the stub tears off.
    const dash = new THREE.PlaneGeometry(1, 3);
    for (let y = -h / 2 + 4; y <= h / 2 - 5; y += 6) add(dash.clone(), this.mat.line2, -w / 2 + w * 0.34, y + 1.5, z + 0.2);
    dash.dispose();
    // Print: the stub's title and date, then three lines of facts (same boxes as the poster's CSS).
    const bar = (left: number, top: number, bw: number, bh: number, mat: THREE.Material) =>
      add(new THREE.PlaneGeometry(w * bw, bh), mat, -w / 2 + w * left + (w * bw) / 2, h / 2 - h * top - bh / 2, z + 0.3);
    bar(0.08, 0.3, 0.2, 4, this.mat.harbor);
    bar(0.08, 0.54, 0.14, 3, this.mat.line3);
    bar(0.42, 0.26, 0.36, 3, this.mat.line2);
    bar(0.42, 0.46, 0.28, 3, this.mat.line2);
    bar(0.42, 0.66, 0.32, 3, this.mat.line2);
    this.ticket.add(face);
    // The back is printed the same, turned over the same axis the ticket turns on, so halfway
    // through a hop it reads the right way round instead of mirrored.
    const back = face.clone();
    back.rotation.x = Math.PI;
    this.ticket.add(back);

    // The "confirmed" stamp: a ring and a check over the print, front face only, hidden until stop 5.
    this.stamp.clear();
    const sr = Math.min(h * 0.36, w * 0.2);
    const ring = new THREE.Mesh(keep(new THREE.RingGeometry(sr * 0.8, sr, 28)), this.mat.stamp);
    const stroke = Math.max(2, sr * 0.16);
    // The check: a short stroke down to the right, then a long one up to the right.
    const short = new THREE.Mesh(keep(new THREE.PlaneGeometry(sr * 0.5, stroke)), this.mat.stamp);
    short.position.set(-sr * 0.27, -sr * 0.1, 0);
    short.rotation.z = -Math.PI / 4;
    const long = new THREE.Mesh(keep(new THREE.PlaneGeometry(sr * 0.85, stroke)), this.mat.stamp);
    long.position.set(sr * 0.14, -sr * 0.02, 0);
    long.rotation.z = 0.9;
    this.stamp.add(ring, short, long);
    this.stamp.position.set(w / 2 - sr - w * 0.06, 0, depth / 2 + 0.6);
    this.stamp.rotation.z = -0.22;
    this.stamp.visible = false;
    this.ticket.add(this.stamp);

    this.shadow.geometry = keep(new THREE.ShapeGeometry(plate(w, h, r), 4));
  }

  setStopsState(reached: number) {
    if (reached === this.reached) return;
    this.reached = reached;
    this.stopEls.forEach((el, i) => el.toggleAttribute("data-reached", i <= reached));
  }
  setTarget(p: number) {
    this.target = p;
  }
  setVisible(v: boolean) {
    this.visible = v;
  }
  get canDraw() {
    return this.visible && !document.hidden;
  }

  /** Advance one frame. Returns true while still settling. */
  frame(rawDelta: number, onFirst: () => void) {
    const n = this.stops.length;
    if (n < 2) return false;
    const delta = Math.min(rawDelta, 1 / 30);
    this.current += (this.target - this.current) * (1 - Math.exp(-delta * 6));
    if (Math.abs(this.target - this.current) < 0.0005) this.current = this.target;

    // Rest on a stop for the outer 20% of each stretch, hop across the middle 60%.
    const s = this.current * (n - 1);
    const k = Math.min(Math.floor(s), n - 2);
    const g = smooth(clamp01((s - k - 0.2) / 0.6));
    const arc = Math.sin(Math.PI * g);
    const from = this.stops[k];
    const to = this.stops[k + 1];
    const x = this.rest.x + (to.x - from.x) * g + (from.x - this.stops[0].x);
    const lift = arc * Math.min(26, this.size.h * 0.17);

    this.ticket.position.set(x, this.rest.y + lift, 10);
    this.ticket.rotation.set(Math.PI * 2 * g, 0, -0.1 * arc);
    this.ticket.scale.setScalar(1 + 0.15 * arc);

    // The shadow follows the ticket, a little further out and fainter the higher it goes, and
    // narrows with the ticket as it turns.
    const off = 2 + 4 * arc;
    const scale = 1 + 0.15 * arc;
    this.shadow.position.set(x + off, this.rest.y + lift - off, -20);
    this.shadow.scale.set(scale, Math.max(0.05, Math.abs(Math.cos(Math.PI * 2 * g))) * scale, 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.1 - 0.05 * arc;

    // The harbor line fills up to where the ticket is.
    const filled = from.x - this.stops[0].x + (to.x - from.x) * g;
    this.fill.visible = filled > 0.5;
    this.fill.scale.set(Math.max(filled, 0.001), 2, 1);
    this.fill.position.set(this.stops[0].x + filled / 2, from.y, 0.5);

    this.setStopsState(k + (g >= 0.5 ? 1 : 0));

    // Resting on stop 5 (the last 5% of the route), the stamp presses on: large and faint to flat and set.
    const st = smooth(clamp01((this.current - 0.95) / 0.05));
    this.stamp.visible = st > 0.001;
    this.mat.stamp.opacity = 0.85 * st;
    this.stamp.scale.setScalar(1.4 - 0.4 * st);

    if (!this.drawn) {
      this.drawn = true;
      requestAnimationFrame(onFirst);
    }
    return this.current !== this.target;
  }

  dispose() {
    this.ticketParts.geometries.forEach((g) => g.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}

function Route({ driver, frame, onFirstFrame }: { driver: RouteDriver; frame: HTMLElement; onFirstFrame: () => void }) {
  const { size, invalidate } = useThree();

  useEffect(() => {
    driver.measure(frame);
    invalidate();
  }, [driver, frame, size, invalidate]);

  useFrame((_, delta) => {
    const settling = driver.frame(delta, onFirstFrame);
    if (settling && driver.canDraw) invalidate();
  });

  return <primitive object={driver.group} />;
}

export function RouteTicketScene({ frame, onReady, onLost, progress }: RouteTicketSceneProps) {
  const [driver] = useState(() => new RouteDriver());
  const invalidateRef = useRef<(() => void) | null>(null);
  const dpr = useMemo<[number, number]>(() => {
    const phone = window.matchMedia("(pointer: coarse), (max-width: 47.99rem)").matches;
    return [1, Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2)];
  }, []);

  useEffect(() => () => driver.dispose(), [driver]);

  // Progress from the journey's motion value when given; otherwise from passive scroll: 0 while
  // the strip's top is in the lowest 8% of the screen, 1 once it has risen another half screen.
  useEffect(() => {
    const redraw = () => {
      if (driver.canDraw) invalidateRef.current?.();
    };
    const update = () => {
      if (progress) {
        driver.setTarget(clamp01(progress.get()));
      } else {
        const top = frame.getBoundingClientRect().top;
        const vh = window.innerHeight || 1;
        driver.setTarget(clamp01((vh * 0.92 - top) / (vh * 0.5)));
      }
      redraw();
    };
    update();
    const unsubscribe = progress?.on("change", update);
    const ro = new ResizeObserver(() => {
      driver.measure(frame);
      update();
    });
    ro.observe(frame);
    const io = new IntersectionObserver(([e]) => {
      driver.setVisible(e.isIntersecting);
      redraw();
    });
    io.observe(frame);
    if (!progress) window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    document.addEventListener("visibilitychange", redraw);
    return () => {
      unsubscribe?.();
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("visibilitychange", redraw);
    };
  }, [driver, frame, progress]);

  return (
    <div className="rt-scene">
      <Canvas
        orthographic
        flat
        frameloop="demand"
        dpr={dpr}
        events={noEvents}
        resize={{ scroll: false }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power", stencil: false }}
        camera={{ near: 1, far: 1000, position: [0, 0, 500], zoom: 1 }}
        style={{ position: "absolute", inset: 0, pointerEvents: "none", touchAction: "pan-y" }}
        onCreated={({ gl, invalidate }) => {
          invalidateRef.current = invalidate;
          gl.setClearColor(0x000000, 0);
          gl.domElement.setAttribute("aria-hidden", "true");
          gl.domElement.addEventListener("webglcontextlost", onLost, { once: true });
        }}
      >
        <Route driver={driver} frame={frame} onFirstFrame={onReady} />
      </Canvas>
    </div>
  );
}
