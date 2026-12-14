"use client";

import type { ReactNode } from "react";
import { Button } from "./button";

/** Opens the browser's print dialog, which also saves as PDF. */
export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      Print
    </Button>
  );
}

/**
 * A page that prints on A4 portrait (app/globals.css): only this block reaches the paper,
 * under a heading that says what it is, who it is for and when it was printed.
 */
export function PrintReport({ title, audience, now, children }: { title: string; audience: string; now: Date; children: ReactNode }) {
  const printed = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "long", timeStyle: "short" }).format(now);
  return (
    <div className="print-area print-report">
      <header className="print-report-head mb-4 hidden border-b border-line-2 pb-3 print:block">
        <p className="text-2xl font-bold">{title}</p>
        <p className="text-sm">For {audience}</p>
        <p className="text-sm">Printed {printed}</p>
      </header>
      {children}
    </div>
  );
}
