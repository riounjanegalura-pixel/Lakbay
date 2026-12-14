"use client";

import { Bar, BarChart, Rectangle, XAxis, YAxis, type BarShapeProps } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/shadcn/chart";

const CONFIG: ChartConfig = { fill: { label: "Seats filled", color: "var(--color-harbor)" } };
const ROW = 44;

export type SeatRow = { id: string; name: string; taken: number; total: number; min: number | null };

/** The filled share of each departure, with a mark at the minimum it needs to run. */
function SeatBar(props: BarShapeProps) {
  const track = props.background;
  const { min, total } = props.payload as SeatRow;
  const x = track && min !== null && total > 0 ? Number(track.x) + Number(track.width) * Math.min(1, min / total) : null;
  return (
    <g>
      <Rectangle {...props} radius={[0, 4, 4, 0]} />
      {x !== null ? <line x1={x} x2={x} y1={Number(track!.y) - 4} y2={Number(track!.y) + Number(track!.height) + 4} stroke="var(--color-ink)" strokeWidth={2} /> : null}
    </g>
  );
}

/** Decorative twin of the list under it, which carries the same numbers as text. */
export function SeatsChart({ rows }: { rows: SeatRow[] }) {
  const data = rows.map((r) => ({ ...r, share: r.total ? Math.round((r.taken / r.total) * 100) : 0, label: `${r.taken} of ${r.total}` }));
  return (
    <div aria-hidden="true">
      <ChartContainer config={CONFIG} className="aspect-auto w-full" style={{ height: data.length * ROW }}>
        <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8, top: 0, bottom: 0 }}>
          <XAxis type="number" domain={[0, 100]} hide />
          <YAxis type="category" dataKey="name" width={160} tickLine={false} axisLine={false} tickFormatter={(n: string) => (n.length > 18 ? `${n.slice(0, 17).trimEnd()}…` : n)} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator formatter={(_, __, item) => `${item.payload.label} seats`} />} />
          <Bar dataKey="share" fill="var(--color-fill)" barSize={16} background={{ fill: "var(--color-paper-2)", radius: 4 }} shape={SeatBar} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
      <p className="mt-2 flex items-center gap-2 text-xs text-ink-3">
        <span className="inline-block h-3 w-0.5 bg-ink" /> Minimum joiners needed to run
      </p>
      {/* On paper there is no tooltip, so the counts are written out. */}
      <ul className="hidden text-sm print:mt-2 print:block">
        {data.map((r) => (
          <li key={r.id}>{`${r.name}: ${r.label} seats${r.min !== null ? `, minimum ${r.min}` : ""}`}</li>
        ))}
      </ul>
    </div>
  );
}
