"use client";

import { Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/shadcn/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/shadcn/chart";
import { bookingsByStatus, paymentsByMonth } from "@/lib/db/reporting";
import type { DbState } from "@/lib/db/types";
import { formatPeso } from "@/lib/format";

const MONEY: ChartConfig = { value: { label: "Verified", color: "var(--color-harbor)" } };
const STATUS: ChartConfig = { value: { label: "Bookings" } };
/** One colour per status, in the order bookingsByStatus returns them; the legend names each. */
const SLICES = ["#2a78d6", "#1baf7a", "#eda100", "#4a3aa7", "#e34948"];
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });

/** The two overview charts: everything on Lakbay for the admin, one organizer's own with an id. */
export function Trends({ db, now, organizerId, className }: { db: DbState; now: Date; organizerId?: string; className?: string }) {
  const money = paymentsByMonth(db, now, organizerId);
  const status = bookingsByStatus(db, organizerId).map((s, i) => ({ ...s, fill: SLICES[i] }));
  const total = status.reduce((n, s) => n + s.value, 0);
  return (
    <section aria-labelledby="trends-h" className={className}>
      <h2 id="trends-h" className="mb-3 text-xl font-bold">
        Charts
      </h2>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="min-w-0 border-line shadow-paper">
          <CardHeader>
            <CardTitle>
              <h3>Verified payments, last 6 months</h3>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={MONEY} className="aspect-auto h-64 w-full">
              <BarChart accessibilityLayer data={money} margin={{ top: 8, right: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(l: string) => l.split(" ")[0]} />
                <YAxis tickLine={false} axisLine={false} width={52} tickFormatter={(n: number) => `₱${compact.format(n)}`} />
                <ChartTooltip content={<ChartTooltipContent formatter={(v) => formatPeso(Number(v))} />} />
                <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
            {/* The same figures in words: for screen readers, and on paper where there is no tooltip. */}
            <ul className="sr-only print:not-sr-only print:mt-3 print:grid print:grid-cols-3 print:gap-x-4 print:text-sm">
              {money.map((m) => (
                <li key={m.label}>{`${m.label}: ${formatPeso(m.value)}`}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card className="min-w-0 border-line shadow-paper">
          <CardHeader>
            <CardTitle>
              <h3>Bookings by status</h3>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <ChartContainer config={STATUS} className="aspect-square h-56 w-56 flex-none">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="label" hideLabel />} />
                <Pie data={total ? status : []} dataKey="value" nameKey="label" innerRadius={62} outerRadius={100} strokeWidth={2} stroke="var(--color-card)" isAnimationActive={false}>
                  {status.map((s) => (
                    <Cell key={s.label} fill={s.fill} />
                  ))}
                  <Label position="center" className="fill-ink text-2xl font-bold" value={total} />
                </Pie>
              </PieChart>
            </ChartContainer>
            <ul className="min-w-48 flex-1 space-y-2 text-sm">
              {status.map((s) => (
                <li key={s.label} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-3 flex-none rounded-sm" style={{ background: s.fill }} />
                  <span className="min-w-0 flex-1 text-ink-2">{s.label}</span>
                  <span className="font-mono font-semibold tabular">{s.value}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
