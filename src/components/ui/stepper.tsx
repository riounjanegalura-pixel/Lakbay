"use client";

import { useId } from "react";
import { Icon } from "./icon";

/** A small number picker: − value +. Buttons disable at the bounds. */
export function Stepper({
  label,
  value,
  min = 1,
  max,
  onChange,
  unit,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (n: number) => void;
  unit: (n: number) => string;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex items-center justify-between gap-3">
      <span id={`${id}-label`} className="font-semibold">
        {label}
      </span>
      <div className="flex items-center gap-1 rounded-md border border-line-3 bg-card p-0.5">
        <button
          type="button"
          className="btn btn-quiet btn-sm px-2 pointer-coarse:min-w-11"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Fewer ${unit(2)}`}
        >
          <Icon name="minus" size={18} />
        </button>
        <output aria-live="polite" className="min-w-[5.5rem] text-center font-mono tabular font-semibold">
          {value} {unit(value)}
        </output>
        <button
          type="button"
          className="btn btn-quiet btn-sm px-2 pointer-coarse:min-w-11"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`More ${unit(2)}`}
        >
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  );
}
