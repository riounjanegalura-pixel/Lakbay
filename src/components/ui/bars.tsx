import type { Bar } from "@/lib/db/reporting";

/**
 * A one-series horizontal bar chart. Every value is printed, so the list reads the same
 * without the bars (screen reader, print, forced colors) and needs no hover or legend.
 */
export function BarChart({ id, title, bars, format = String }: { id: string; title: string; bars: Bar[]; format?: (n: number) => string }) {
  const top = Math.max(1, ...bars.map((b) => b.value));
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
      <h3 id={id} className="font-bold">
        {title}
      </h3>
      {bars.length === 0 ? <p className="mt-3 text-sm text-ink-3">Nothing to show yet.</p> : null}
      <ul className="mt-3 space-y-3">
        {bars.map((b, i) => (
          <li key={`${b.label}-${i}`}>
            <p className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">{b.label}</span>
              <span className="flex-none font-mono font-semibold tabular">{b.text ?? format(b.value)}</span>
            </p>
            <div aria-hidden="true" className="mt-1 h-2 rounded-r-sm bg-paper-2">
              <div className="h-full rounded-r-sm bg-harbor" style={{ width: `${Math.min(100, (b.value / (b.max || top)) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
