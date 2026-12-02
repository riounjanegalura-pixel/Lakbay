"use client";

import Slider from "@mui/material/Slider";
import { formatPeso } from "@/lib/format";

/** Slider steps in pesos: fine enough to tell trips apart, coarse enough to drag on a phone. */
export const PRICE_STEP = 500;

/** The slider's ends: the cheapest and dearest trip on sale, rounded out to a whole step. */
export function priceBoundsOf(prices: number[]): [number, number] {
  if (prices.length === 0) return [0, 20000];
  const lo = Math.floor(Math.min(...prices) / PRICE_STEP) * PRICE_STEP;
  const hi = Math.ceil(Math.max(...prices) / PRICE_STEP) * PRICE_STEP;
  return lo === hi ? [lo, lo + PRICE_STEP] : [lo, hi];
}

/**
 * Price per joiner as a Material UI range slider with two thumbs. A thumb resting on its end
 * means "no limit" (null), so dragging back to the edge clears that side of the filter. Both
 * thumbs are keyboard operable (arrows, Page Up/Down, Home/End) and read out in pesos; the
 * chosen range is also written in words above the track, never only by thumb position.
 */
export function PriceRange({
  id,
  bounds,
  min,
  max,
  onChange,
}: {
  id: string;
  bounds: [number, number];
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}) {
  const [lo, hi] = bounds;
  const value: [number, number] = [Math.max(lo, Math.min(min ?? lo, hi)), Math.min(hi, Math.max(max ?? hi, lo))];
  const label = (n: number) => formatPeso(n);
  const summary =
    min === null && max === null
      ? "Any price"
      : min === null
        ? `Up to ${label(value[1])}`
        : max === null
          ? `From ${label(value[0])}`
          : `${label(value[0])} to ${label(value[1])}`;

  return (
    <fieldset>
      <legend id={`${id}-legend`} className="field-label">
        Price per joiner
      </legend>
      <p className="-mt-1 font-mono text-sm font-semibold tabular text-ink" aria-live="polite">
        {summary}
      </p>
      <div className="px-2.5 pt-1">
        <Slider
          id={id}
          value={value}
          min={lo}
          max={hi}
          step={PRICE_STEP}
          disableSwap
          valueLabelDisplay="auto"
          valueLabelFormat={label}
          getAriaLabel={(i) => (i === 0 ? "Lowest price per joiner" : "Highest price per joiner")}
          getAriaValueText={label}
          onChange={(_, v) => {
            const [a, b] = v as number[];
            onChange(a <= lo ? null : a, b >= hi ? null : b);
          }}
        />
      </div>
      <p className="-mt-1 flex justify-between font-mono text-xs tabular text-ink-3" aria-hidden="true">
        <span>{label(lo)}</span>
        <span>{label(hi)}</span>
      </p>
    </fieldset>
  );
}
