"use client";

import type { ReactNode } from "react";
import { bookingsByStatus, paymentsByMonth } from "@/lib/db/reporting";
import type { DbState } from "@/lib/db/types";
import { formatPeso } from "@/lib/format";
import { Button } from "./button";

/** Opens the browser's print dialog, which also saves as PDF. */
export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      Print report
    </Button>
  );
}

export interface ReportTable {
  heading: string;
  columns: string[];
  rows: (string | number)[][];
}

/** A row of totals: the labels across the top, one row of figures under them. */
export const totalsTable = (heading: string, totals: [string, string | number][]): ReportTable => ({
  heading,
  columns: totals.map(([label]) => label),
  rows: [totals.map(([, value]) => value)],
});

/** The two charts on the overviews, as tables. */
export function trendTables(db: DbState, now: Date, organizerId?: string): ReportTable[] {
  return [
    { heading: "Verified payments, last 6 months", columns: ["Month", "Verified"], rows: paymentsByMonth(db, now, organizerId).map((m) => [m.label, formatPeso(m.value)]) },
    { heading: "Bookings by status", columns: ["Status", "Bookings"], rows: bookingsByStatus(db, organizerId).map((s) => [s.label, s.value]) },
  ];
}

/**
 * A page that prints as a report document on A4 portrait (app/globals.css). The screen shows `children`;
 * the paper gets a header band, what the report is and who it is for, and the figures as tables.
 */
export function PrintReport({ title, audience, now, tables, children }: { title: string; audience: string; now: Date; tables: ReportTable[]; children: ReactNode }) {
  const printed = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "long", timeStyle: "short" }).format(now);
  return (
    <div className="print-area print-report">
      <div className="print:hidden">{children}</div>
      <div className="report-doc hidden print:block">
        <div className="report-band">
          <p className="report-brand">Lakbay</p>
          <p>Group travel bookings</p>
          <p>Reports</p>
        </div>
        <p className="report-title">{title}</p>
        <p>Prepared for: {audience}</p>
        <p>Printed: {printed}</p>
        {tables.map((t) => (
          <section key={t.heading}>
            <h2>{t.heading}</h2>
            <table>
              <thead>
                <tr>
                  {t.columns.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.length ? (
                  t.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j}>{cell}</td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={t.columns.length}>Nothing to show yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        ))}
        <p className="report-end">End of report. Figures are as of the time printed.</p>
      </div>
    </div>
  );
}
