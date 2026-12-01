/**
 * The landing map: a printed chart of the Philippines with a dotted route
 * through four places Lakbay's organizers run trips to.
 *
 * Shared by the static poster (SVG, server-rendered, no JS) and the lazy 3D
 * scene, so the poster IS the scene's first frame. Both use the same
 * orthographic projection, which is affine: a point at map position (x, n)
 * and height h lands on screen at x across and n·cos(tilt) + h·sin(tilt) up.
 *
 * No three.js import here: this module must stay tiny and server-safe.
 * Outlines are stylised from longitude/latitude (1 unit = 0.1°), not survey data.
 */

/** Token colors as sRGB hex, converted from the OKLCH tokens in globals.css (three.js cannot read oklch()). */
export const MAP_COLORS = {
  sea: "#d9ebf3", // harbor-wash
  land: "#fefcf7", // card
  highland: "#f1eade", // paper-2
  peak: "#d9d3c9", // line
  side: "#c2b9ad", // line-2
  coast: "#8d8579", // line-3
  grid: "#00445a", // harbor (drawn at low opacity)
  shadow: "#00445a",
  routeAhead: "#6d97aa", // harbor mixed toward the sea: the part still to travel
  routeDone: "#003345", // harbor-ink: the part travelled
  stopRing: "#00445a",
  stopFace: "#fefcf7",
  pin: "#c94905", // sun: the one small accent
  label: "#122229", // ink
} as const;

/** Rest pose: camera tilt from vertical. The poster is drawn at this pose. */
export const TILT_DEG = 62;
export const GRID_OPACITY = 0.2;
export const SHADOW_OPACITY = 0.1;
export const SHADOW_OFFSET: [number, number] = [0.6, -0.6];
export const LABEL_SIZE = 4.3; // map units: about 12px on a 360px phone, 16px in the desktop column

type LonLat = [number, number];
const toMap = ([lon, lat]: LonLat): [number, number] => [
  +((lon - 121.8) * 10).toFixed(2),
  +((lat - 12.5) * 10).toFixed(2),
];
/** Chaikin corner cutting: turns the hand-placed points into soft, printed-looking coastlines. */
function smooth(pts: [number, number][], rounds = 2): [number, number][] {
  let out = pts;
  for (let r = 0; r < rounds; r++) {
    const next: [number, number][] = [];
    for (let i = 0; i < out.length; i++) {
      const [ax, ay] = out[i];
      const [bx, by] = out[(i + 1) % out.length];
      next.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by], [0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by]);
    }
    out = next;
  }
  return out.map(([x, n]) => [+x.toFixed(1), +n.toFixed(1)]);
}
const ring = (pts: LonLat[]) => smooth(pts.map(toMap));

export type Layer = { pts: [number, number][]; base: number; height: number; tone: "land" | "highland" | "peak" };
export type Island = { name: string; layers: Layer[] };

const LAND_H = 1.6;
const HIGH_H = 1.4;
const PEAK_H = 1.2;
const land = (name: string, pts: LonLat[], extra: Layer[] = []): Island => ({
  name,
  layers: [{ pts: ring(pts), base: 0, height: LAND_H, tone: "land" }, ...extra],
});

export const ISLANDS: Island[] = [
  land(
    "Luzon",
    [
      [120.6, 18.5], [121.2, 18.6], [122.2, 18.5], [122.3, 17.5], [122.2, 16.3], [121.6, 15.8], [121.6, 14.8],
      [122.0, 14.2], [122.6, 14.3], [123.1, 13.8], [123.9, 13.8], [124.1, 13.0], [123.9, 12.6], [123.3, 12.9],
      [122.6, 13.5], [121.9, 13.8], [121.4, 13.7], [120.9, 13.9], [120.6, 14.5], [120.4, 14.9], [119.9, 15.4],
      [119.8, 16.3], [120.3, 16.6], [120.4, 17.6],
    ],
    [
      // The Cordillera: Sagada and Mt. Pulag sit up here.
      { pts: ring([[120.7, 18.0], [121.3, 18.1], [121.5, 17.0], [121.2, 16.2], [120.7, 16.4], [120.6, 17.2]]), base: LAND_H, height: HIGH_H, tone: "highland" },
      { pts: ring([[120.8, 17.5], [121.15, 17.4], [121.1, 16.6], [120.8, 16.75]]), base: LAND_H + HIGH_H, height: PEAK_H, tone: "peak" },
    ],
  ),
  land("Mindoro", [[120.4, 13.5], [121.2, 13.4], [121.5, 12.9], [121.4, 12.2], [120.9, 12.3], [120.5, 12.9]]),
  land("Palawan", [
    [119.3, 11.4], [119.7, 10.9], [119.8, 10.4], [119.2, 9.6], [118.4, 8.8], [117.3, 8.4], [117.2, 8.6],
    [118.0, 9.4], [118.8, 10.3], [119.2, 11.0],
  ]),
  land("Busuanga", [[119.85, 12.25], [120.35, 12.15], [120.3, 11.8], [119.8, 11.9]]),
  land("Panay", [[121.9, 11.9], [122.6, 11.5], [122.9, 10.9], [122.4, 10.5], [121.9, 10.5], [122.0, 11.3]]),
  land("Negros", [[122.9, 10.9], [123.5, 10.8], [123.3, 10.0], [123.2, 9.1], [122.9, 9.0], [122.4, 9.6], [122.7, 10.4]]),
  land("Cebu", [[124.0, 11.3], [124.1, 10.6], [123.6, 9.9], [123.4, 9.5], [123.6, 10.1], [123.8, 10.8]]),
  land("Bohol", [[123.8, 10.1], [124.4, 10.15], [124.6, 9.7], [124.0, 9.6], [123.8, 9.8]]),
  land("Samar", [[124.3, 12.6], [125.0, 12.5], [125.7, 11.6], [125.5, 11.0], [125.0, 11.3], [124.6, 11.4], [124.3, 12.0]]),
  land("Leyte", [[124.4, 11.5], [125.0, 11.3], [125.1, 10.4], [125.3, 10.0], [124.8, 10.0], [124.6, 10.8], [124.3, 11.0]]),
  land(
    "Mindanao",
    [
      [123.3, 8.6], [124.0, 8.3], [124.6, 8.5], [125.5, 9.0], [125.6, 9.8], [126.1, 9.3], [126.6, 7.8], [126.2, 6.9],
      [125.6, 7.3], [125.4, 6.0], [124.2, 6.3], [124.0, 7.3], [123.0, 7.6], [122.1, 7.0], [121.9, 7.2], [122.6, 8.0],
      [123.0, 8.0],
    ],
    [{ pts: ring([[124.3, 8.0], [125.2, 8.2], [125.3, 7.4], [124.6, 7.1], [124.1, 7.5]]), base: LAND_H, height: HIGH_H, tone: "highland" }],
  ),
  land("Siargao", [[125.95, 10.05], [126.2, 9.9], [126.1, 9.65], [125.9, 9.8]]),
  land("Camiguin", [[124.6, 9.28], [124.82, 9.22], [124.78, 9.08], [124.6, 9.12]]),
  land("Batanes", [[121.85, 20.55], [122.05, 20.5], [122.0, 20.3], [121.82, 20.35]]),
];

/** Route stops: real destinations in the sample trips. The pin starts at the first. */
export type Stop = { name: string; at: [number, number]; h: number; label: { dx: number; dy: number; align: "start" | "end" | "middle" } };
export const STOPS: Stop[] = [
  { name: "Sagada", at: toMap([120.95, 17.05]), h: LAND_H + HIGH_H + PEAK_H, label: { dx: 2.6, dy: 0.2, align: "start" } },
  { name: "Coron", at: toMap([120.1, 12.02]), h: LAND_H, label: { dx: -2.6, dy: 0.2, align: "end" } },
  { name: "Bohol", at: toMap([124.2, 9.88]), h: LAND_H, label: { dx: 0, dy: -4.6, align: "middle" } },
  { name: "Siargao", at: toMap([126.06, 9.86]), h: LAND_H, label: { dx: 1.2, dy: 3.6, align: "end" } },
];

const STOP_TOP = 0.35; // stop disc thickness above the land
const DOT_GAP = 2.2;

/** Dots along each hop: a quadratic arc lifted off the map, like a printed route. 3D points [x, n, h]. */
function buildRoute(): [number, number, number][] {
  const dots: [number, number, number][] = [];
  for (let i = 0; i < STOPS.length - 1; i++) {
    const a = STOPS[i];
    const b = STOPS[i + 1];
    const ah = a.h + STOP_TOP;
    const bh = b.h + STOP_TOP;
    const len = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
    const lift = Math.min(9, len * 0.2);
    const c: [number, number, number] = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2, (ah + bh) / 2 + lift * 2];
    const n = Math.max(4, Math.round(len / DOT_GAP));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      dots.push([
        u * u * a.at[0] + 2 * u * t * c[0] + t * t * b.at[0],
        u * u * a.at[1] + 2 * u * t * c[1] + t * t * b.at[1],
        u * u * ah + 2 * u * t * c[2] + t * t * bh,
      ]);
    }
  }
  return dots.map((d) => [+d[0].toFixed(2), +d[1].toFixed(2), +d[2].toFixed(2)]);
}
export const ROUTE = buildRoute();
export const STOP_RADIUS = 1.15;
export const DOT_RADIUS = 0.42;

/** Graticule every 2°, clipped to the chart. */
export const GRID = {
  lons: [118, 120, 122, 124, 126].map((l) => +((l - 121.8) * 10).toFixed(2)),
  lats: [6, 8, 10, 12, 14, 16, 18, 20].map((l) => +((l - 12.5) * 10).toFixed(2)),
  x: [-52, 52] as [number, number],
  n: [-70, 86] as [number, number],
};

const rad = (d: number) => (d * Math.PI) / 180;
const COS = Math.cos(rad(TILT_DEG));
const SIN = Math.sin(rad(TILT_DEG));

/** Rest-pose projection to screen units (y grows downward, as in SVG). */
export const project = (x: number, n: number, h = 0): [number, number] => [x, -(n * COS + h * SIN)];

/** Framing: the chart's projected bounds plus a margin. Both renderers fit this box ("contain"). */
export const VIEW = (() => {
  const ys = [GRID.n[0], GRID.n[1]].map((n) => project(0, n)[1]);
  // Side margins leave room for labels as the chart turns with scroll.
  const w = GRID.x[1] - GRID.x[0] + 10;
  const top = Math.min(...ys) - 6;
  const bottom = Math.max(...ys) + 2;
  return { x: GRID.x[0] - 5, y: top, w, h: bottom - top };
})();

/** The point on the sea plane the camera looks at: the projected center of VIEW. */
export const TARGET: [number, number] = [VIEW.x + VIEW.w / 2, -(VIEW.y + VIEW.h / 2) / COS];
