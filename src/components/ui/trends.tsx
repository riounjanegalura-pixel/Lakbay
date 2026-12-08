import { bookingsByStatus, paymentsByMonth } from "@/lib/db/reporting";
import type { DbState } from "@/lib/db/types";
import { formatPeso } from "@/lib/format";
import { BarChart } from "./bars";

/** The two overview charts: everything on Lakbay for the admin, one organizer's own with an id. */
export function Trends({ db, now, organizerId, className }: { db: DbState; now: Date; organizerId?: string; className?: string }) {
  return (
    <section aria-labelledby="trends-h" className={className}>
      <h2 id="trends-h" className="mb-3 text-xl font-bold">
        Charts
      </h2>
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        <BarChart id="chart-money" title="Verified payments, last 6 months" bars={paymentsByMonth(db, now, organizerId)} format={formatPeso} />
        <BarChart id="chart-status" title="Bookings by status" bars={bookingsByStatus(db, organizerId)} />
      </div>
    </section>
  );
}
