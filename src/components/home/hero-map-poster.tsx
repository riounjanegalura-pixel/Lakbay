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
  TILT_DEG,
  VIEW,
  project,
  type Layer,
} from "./landing-map";

/**
 * The static poster: the landing map drawn as SVG at the scene's rest pose.
 * A Server Component, so it ships as markup with no JavaScript. It is what
 * everyone sees first, and all that reduced-motion, no-WebGL, weak-device and
 * blocked-script visitors ever see. Decorative: the hero text says it all.
 */
const COS = Math.cos((TILT_DEG * Math.PI) / 180);
const pts = (layer: Layer["pts"], h: number, off: [number, number] = [0, 0]) =>
  layer.map(([x, n]) => project(x + off[0], n + off[1], h).map((v) => v.toFixed(2)).join(",")).join(" ");
const centroidN = (p: Layer["pts"]) => p.reduce((s, q) => s + q[1], 0) / p.length;
const TONE = { land: C.land, highland: C.highland, peak: C.peak } as const;
/** Farther north is farther from the camera: draw it first. */
const ORDERED = [...ISLANDS].sort((a, b) => centroidN(b.layers[0].pts) - centroidN(a.layers[0].pts));

export function HeroMapPoster() {
  const start = STOPS[0];
  const [tipX, tipY] = project(start.at[0], start.at[1], start.h + 0.35);
  const [headX, headY] = project(start.at[0], start.at[1], start.h + 0.35 + 2.6);
  return (
    <svg
      className="hero-map-poster"
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <g stroke={C.grid} strokeOpacity={GRID_OPACITY} strokeWidth={1} vectorEffect="non-scaling-stroke">
        {GRID.lons.map((x) => {
          const [x1, y1] = project(x, GRID.n[0]);
          const [, y2] = project(x, GRID.n[1]);
          return <line key={`x${x}`} x1={x1} y1={y1} x2={x1} y2={y2} vectorEffect="non-scaling-stroke" />;
        })}
        {GRID.lats.map((n) => {
          const [, y] = project(0, n);
          return <line key={`n${n}`} x1={GRID.x[0]} y1={y} x2={GRID.x[1]} y2={y} vectorEffect="non-scaling-stroke" />;
        })}
      </g>
      <g fill={C.shadow} fillOpacity={SHADOW_OPACITY}>
        {ISLANDS.map((isl) => (
          <polygon key={isl.name} points={pts(isl.layers[0].pts, 0, SHADOW_OFFSET)} />
        ))}
      </g>
      {ORDERED.map((isl) => (
        <g key={isl.name}>
          {isl.layers.map((l, i) => (
            <g key={i}>
              <polygon points={pts(l.pts, l.base)} fill={C.side} />
              <polygon points={pts(l.pts, l.base + l.height / 2)} fill={C.side} />
              <polygon
                points={pts(l.pts, l.base + l.height)}
                fill={TONE[l.tone]}
                stroke={l.tone === "land" ? C.coast : "none"}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
        </g>
      ))}
      {STOPS.map((s) => {
        const [x, y] = project(s.at[0], s.at[1], s.h + 0.2);
        const [, y2] = project(s.at[0], s.at[1], s.h + 0.35);
        return (
          <g key={s.name}>
            <ellipse cx={x} cy={y} rx={STOP_RADIUS} ry={STOP_RADIUS * COS} fill={C.stopRing} />
            <ellipse cx={x} cy={y2} rx={0.7} ry={0.7 * COS} fill={C.stopFace} />
          </g>
        );
      })}
      <g fill={C.routeAhead}>
        {ROUTE.map(([x, n, h], i) => {
          const [cx, cy] = project(x, n, h);
          return <circle key={i} cx={cx.toFixed(2)} cy={cy.toFixed(2)} r={DOT_RADIUS} />;
        })}
      </g>
      <g fill={C.pin}>
        <path d={`M${tipX} ${tipY} L${headX - 0.55} ${headY} L${headX + 0.55} ${headY} Z`} />
        <circle cx={headX} cy={headY} r={0.95} />
      </g>
      <g
        fontFamily="var(--font-mono)"
        fontSize={LABEL_SIZE}
        fontWeight={500}
        fill={C.label}
        stroke={C.sea}
        strokeWidth={LABEL_SIZE * 0.32}
        strokeLinejoin="round"
        paintOrder="stroke"
      >
        {STOPS.map((s) => {
          const [x, y] = project(s.at[0], s.at[1], s.h);
          return (
            <text key={s.name} x={x + s.label.dx} y={y - s.label.dy} textAnchor={s.label.align} dominantBaseline="middle">
              {s.name}
            </text>
          );
        })}
      </g>
    </svg>
  );
}
