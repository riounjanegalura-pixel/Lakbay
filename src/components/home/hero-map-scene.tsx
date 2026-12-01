"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  DOT_RADIUS,
  GRID,
  GRID_OPACITY,
  ISLANDS,
  LABEL_SIZE,
  MAP_COLORS as C,
  ROUTE,
  SHADOW_OFFSET,
  SHADOW_OPACITY,
  STOPS,
  STOP_RADIUS,
  TARGET,
  TILT_DEG,
  VIEW,
  type Layer,
} from "./landing-map";

/**
 * The landing map in 3D. Lazy chunk: only hero-map.tsx imports it, with import().
 *
 * It starts at exactly the poster's pose, so the crossfade is invisible. Then
 * the chart "comes alive" once (it turns 5° over 1.4s, so the paper relief
 * shows its depth) and from there it only moves with scroll: the orange pin
 * travels the route, the travelled dots darken, the chart turns and tilts a
 * little. No idle loop: frames are drawn on demand, only while the map is on
 * screen and the tab is visible. Decorative: no pointer events, no focus.
 */

export type HeroMapSceneProps = { onReady: () => void; onLost: () => void };

const INTRO_MS = 1400;
const DEG = Math.PI / 180;
const CAMERA_DISTANCE = 400;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Map position [x, north, height] to three.js world space (y up, north = -z). */
const world = (x: number, n: number, h: number) => new THREE.Vector3(x, h, -n);

/** No pointer layer at all: the map is decorative, so it adds no listeners. */
const noEvents = () => ({ enabled: false, priority: 0 });

const shapeOf = (pts: Layer["pts"], off: [number, number] = [0, 0]) =>
  new THREE.Shape(pts.map(([x, n]) => new THREE.Vector2(x + off[0], n + off[1])));

/**
 * Owns the chart's three.js objects and its motion state. A plain class, so the
 * per-frame writes (camera, pin, colors, label styles) live outside React.
 */
class MapDriver {
  readonly group = new THREE.Group();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private dots: THREE.InstancedMesh;
  private pin = new THREE.Group();
  private pts: THREE.Vector3[];
  private lengths: number[];
  private done = new THREE.Color(C.routeDone);
  private ahead = new THREE.Color(C.routeAhead);
  private lit = -1;
  private labels: (HTMLElement | null)[] = [];
  private v = new THREE.Vector3();

  private target = 0;
  private current = 0;
  private intro = 0;
  private introStart: number | null = null;
  private visible = true;
  private drawn = false;

  constructor() {
    const keepG = <T extends THREE.BufferGeometry>(g: T) => (this.geometries.push(g), g);
    const keepM = <T extends THREE.Material>(m: T) => (this.materials.push(m), m);
    const flat = (color: string, extra: THREE.MeshBasicMaterialParameters = {}) =>
      keepM(new THREE.MeshBasicMaterial({ color, ...extra }));

    // Graticule on the sea
    const grid: number[] = [];
    for (const x of GRID.lons) grid.push(x, 0, -GRID.n[0], x, 0, -GRID.n[1]);
    for (const n of GRID.lats) grid.push(GRID.x[0], 0, -n, GRID.x[1], 0, -n);
    const gridGeo = keepG(new THREE.BufferGeometry());
    gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(grid, 3));
    this.group.add(
      new THREE.LineSegments(gridGeo, keepM(new THREE.LineBasicMaterial({ color: C.grid, transparent: true, opacity: GRID_OPACITY }))),
    );

    // Paper shadows on the sea, then each island as stacked paper layers (flat colors, no lights)
    const shadowMat = flat(C.shadow, { transparent: true, opacity: SHADOW_OPACITY, depthWrite: false, side: THREE.DoubleSide });
    const sideMat = flat(C.side);
    const toneMat = { land: flat(C.land), highland: flat(C.highland), peak: flat(C.peak) };
    const coastMat = keepM(new THREE.LineBasicMaterial({ color: C.coast }));
    for (const island of ISLANDS) {
      const sg = keepG(new THREE.ShapeGeometry(shapeOf(island.layers[0].pts, SHADOW_OFFSET)));
      sg.rotateX(-Math.PI / 2);
      sg.translate(0, 0.02, 0);
      const shadow = new THREE.Mesh(sg, shadowMat);
      shadow.renderOrder = -1;
      this.group.add(shadow);
      for (const layer of island.layers) {
        const g = keepG(new THREE.ExtrudeGeometry(shapeOf(layer.pts), { depth: layer.height, bevelEnabled: false }));
        g.rotateX(-Math.PI / 2); // shape (x, n) at depth z -> world (x, z, -n)
        g.translate(0, layer.base, 0);
        this.group.add(new THREE.Mesh(g, [toneMat[layer.tone], sideMat]));
        if (layer.tone === "land") {
          const top = layer.base + layer.height + 0.01;
          const coast = keepG(new THREE.BufferGeometry().setFromPoints(layer.pts.map(([x, n]) => world(x, n, top))));
          this.group.add(new THREE.LineLoop(coast, coastMat));
        }
      }
    }

    // Stops: a harbor ring with a card face
    const ringGeo = keepG(new THREE.CylinderGeometry(STOP_RADIUS, STOP_RADIUS, 0.2, 24));
    const faceGeo = keepG(new THREE.CylinderGeometry(0.7, 0.7, 0.15, 20));
    const ringMat = flat(C.stopRing);
    const faceMat = flat(C.stopFace);
    for (const s of STOPS) {
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(world(s.at[0], s.at[1], s.h + 0.1));
      const face = new THREE.Mesh(faceGeo, faceMat);
      face.position.copy(world(s.at[0], s.at[1], s.h + 0.275));
      this.group.add(ring, face);
    }

    // Route: one instanced mesh of dots, recolored as the pin travels
    this.dots = new THREE.InstancedMesh(keepG(new THREE.SphereGeometry(DOT_RADIUS, 10, 6)), flat("#ffffff"), ROUTE.length);
    const m = new THREE.Matrix4();
    ROUTE.forEach(([x, n, h], i) => {
      this.dots.setMatrixAt(i, m.makeTranslation(x, h, -n));
      this.dots.setColorAt(i, this.ahead);
    });
    this.group.add(this.dots);

    // The pin: the one orange thing, and small
    const pinMat = flat(C.pin);
    const cone = new THREE.Mesh(keepG(new THREE.ConeGeometry(0.55, 2.6, 12)), pinMat);
    cone.rotation.x = Math.PI; // point down
    cone.position.y = 1.3;
    const head = new THREE.Mesh(keepG(new THREE.SphereGeometry(0.95, 16, 12)), pinMat);
    head.position.y = 2.6;
    this.pin.add(cone, head);
    this.group.add(this.pin);

    // Arc-length table, so progress moves the pin at an even speed
    this.pts = ROUTE.map(([x, n, h]) => world(x, n, h));
    this.lengths = [0];
    for (let i = 1; i < this.pts.length; i++) this.lengths.push(this.lengths[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
  }

  setLabel(k: number, el: HTMLElement | null) {
    this.labels[k] = el;
  }
  setTarget(p: number) {
    this.target = p;
  }
  setVisible(v: boolean) {
    this.visible = v;
  }
  /** Render only when something is on screen to draw. */
  get canDraw() {
    return this.visible && !document.hidden;
  }

  /** Fit VIEW inside the canvas ("contain"), exactly like the poster's viewBox. */
  fit(camera: THREE.Camera, width: number, height: number) {
    const cam = camera as THREE.OrthographicCamera;
    cam.zoom = Math.min(width / VIEW.w, height / VIEW.h);
    cam.updateProjectionMatrix();
  }

  /** Advance one frame. Returns true while still settling (another frame is needed). */
  frame(camera: THREE.Camera, width: number, height: number, elapsed: number, rawDelta: number, onFirst: () => void) {
    const delta = Math.min(rawDelta, 1 / 30);
    // The intro starts on the second frame, after the first (the poster's pose) is on screen.
    if (this.drawn && this.visible && this.introStart === null) this.introStart = elapsed;
    if (this.introStart !== null) this.intro = Math.min(1, ((elapsed - this.introStart) * 1000) / INTRO_MS);

    // Ease toward the scroll target, frame-rate independent.
    this.current += (this.target - this.current) * (1 - Math.exp(-delta * 7));
    if (Math.abs(this.target - this.current) < 0.0005) this.current = this.target;

    const yaw = (-5 * easeOut(this.intro) - 9 * this.current) * DEG;
    const tilt = (TILT_DEG + 5 * this.current) * DEG;
    camera.position.set(
      TARGET[0] + CAMERA_DISTANCE * Math.sin(tilt) * Math.sin(yaw),
      CAMERA_DISTANCE * Math.cos(tilt),
      -TARGET[1] + CAMERA_DISTANCE * Math.sin(tilt) * Math.cos(yaw),
    );
    camera.lookAt(TARGET[0], 0, -TARGET[1]);
    camera.updateMatrixWorld();

    // Pin along the route by arc length; the dots behind it darken.
    const s = this.current * this.lengths[this.lengths.length - 1];
    let i = 1;
    while (i < this.lengths.length - 1 && this.lengths[i] < s) i++;
    const seg = this.lengths[i] - this.lengths[i - 1] || 1;
    this.pin.position.lerpVectors(this.pts[i - 1], this.pts[i], Math.min(1, Math.max(0, (s - this.lengths[i - 1]) / seg)));
    const lit = this.current <= 0 ? -1 : i - 1;
    if (lit !== this.lit) {
      for (let k = 0; k < this.pts.length; k++) this.dots.setColorAt(k, k <= lit ? this.done : this.ahead);
      if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
      this.lit = lit;
    }

    // HTML labels follow their stops: crisp text in the poster's font and size.
    const zoom = (camera as THREE.OrthographicCamera).zoom;
    STOPS.forEach((stop, k) => {
      const el = this.labels[k];
      if (!el) return;
      this.v.copy(world(stop.at[0], stop.at[1], stop.h)).project(camera);
      const x = ((this.v.x + 1) / 2) * width + stop.label.dx * zoom;
      const y = ((1 - this.v.y) / 2) * height - stop.label.dy * zoom;
      const shift = stop.label.align === "start" ? "0" : stop.label.align === "end" ? "-100%" : "-50%";
      el.style.fontSize = `${LABEL_SIZE * zoom}px`;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${shift}, -50%)`;
    });

    if (!this.drawn) {
      this.drawn = true;
      requestAnimationFrame(onFirst);
    }
    return this.current !== this.target || this.introStart === null || this.intro < 1;
  }

  dispose() {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.dots.dispose();
  }
}

function Chart({ driver, onFirstFrame }: { driver: MapDriver; onFirstFrame: () => void }) {
  const { camera, size, invalidate } = useThree();

  useEffect(() => {
    driver.fit(camera, size.width, size.height);
    invalidate();
  }, [driver, camera, size, invalidate]);

  useFrame((state, delta) => {
    const settling = driver.frame(camera, size.width, size.height, state.clock.elapsedTime, delta, onFirstFrame);
    if (settling && driver.canDraw) invalidate();
  });

  return <primitive object={driver.group} />;
}

export function HeroMapScene({ onReady, onLost }: HeroMapSceneProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [driver] = useState(() => new MapDriver());
  const invalidateRef = useRef<(() => void) | null>(null);
  const dpr = useMemo<[number, number]>(() => {
    const phone = window.matchMedia("(pointer: coarse), (max-width: 47.99rem)").matches;
    return [1, Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 2)];
  }, []);

  useEffect(() => () => driver.dispose(), [driver]);

  // Scroll progress from passive listeners only: 0 at the top of the page (or
  // when the map first enters the viewport), 1 once 60% of it has scrolled past.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let docTop = 0;
    let height = 0;
    const redraw = () => {
      if (driver.canDraw) invalidateRef.current?.();
    };
    const measure = () => {
      const r = wrap.getBoundingClientRect();
      docTop = r.top + window.scrollY;
      height = r.height;
    };
    const update = () => {
      const start = Math.max(0, docTop - window.innerHeight);
      const end = docTop + height * 0.6;
      driver.setTarget(Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start))));
      redraw();
    };
    measure();
    update();
    const ro = new ResizeObserver(() => {
      measure();
      update();
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(([e]) => {
      driver.setVisible(e.isIntersecting);
      redraw();
    });
    io.observe(wrap);
    window.addEventListener("scroll", update, { passive: true });
    document.addEventListener("visibilitychange", redraw);
    return () => {
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", update);
      document.removeEventListener("visibilitychange", redraw);
    };
  }, [driver]);

  return (
    <div ref={wrapRef} className="hero-map-scene">
      <Canvas
        orthographic
        flat
        frameloop="demand"
        dpr={dpr}
        events={noEvents}
        resize={{ scroll: false }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power", stencil: false }}
        camera={{ near: 1, far: 1000, position: [0, CAMERA_DISTANCE, 0] }}
        style={{ position: "absolute", inset: 0, pointerEvents: "none", touchAction: "pan-y" }}
        onCreated={({ gl, invalidate }) => {
          invalidateRef.current = invalidate;
          gl.setClearColor(0x000000, 0);
          gl.domElement.setAttribute("aria-hidden", "true");
          gl.domElement.addEventListener("webglcontextlost", onLost, { once: true });
        }}
      >
        <Chart driver={driver} onFirstFrame={onReady} />
      </Canvas>
      <div className="hero-map-labels">
        {STOPS.map((s, k) => (
          <span key={s.name} ref={(el) => driver.setLabel(k, el)}>
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}
