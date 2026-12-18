/** Who gets the transport ticket: the pure selection rules behind the Passenger list. Selection is per booking. */

/** The most bookings one /api/ticket request accepts. */
export const TICKET_BATCH = 25;

export interface SendResult {
  bookingId: string;
  sent: boolean;
  ticketCount?: number;
  reason?: string;
}

export type SelectState = "none" | "some" | "all";

/** Booking ids that can get a ticket, once each and in list order. A booking that is refused is left out. */
export function eligibleIds(rows: readonly { bookingId: string }[], refusalOf: (bookingId: string) => string | null): string[] {
  const seen = new Set<string>();
  for (const r of rows) if (!seen.has(r.bookingId) && refusalOf(r.bookingId) === null) seen.add(r.bookingId);
  return [...seen];
}

/** Tick or untick one booking. Returns a new set. */
export function toggleBooking(selected: ReadonlySet<string>, bookingId: string, on: boolean): Set<string> {
  const next = new Set(selected);
  if (on) next.add(bookingId);
  else next.delete(bookingId);
  return next;
}

/** Select all ticks every eligible booking; clearing it unticks them. */
export function toggleAll(selected: ReadonlySet<string>, eligible: readonly string[], on: boolean): Set<string> {
  const next = new Set(selected);
  for (const id of eligible) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function selectState(selected: ReadonlySet<string>, eligible: readonly string[]): SelectState {
  const n = eligible.filter((id) => selected.has(id)).length;
  if (n === 0) return "none";
  return n === eligible.length ? "all" : "some";
}

/** Keep only bookings that can still get a ticket (a payment or booking may change while the page is open). */
export function pruneSelection(selected: ReadonlySet<string>, eligible: readonly string[]): Set<string> {
  const ok = new Set(eligible);
  return new Set([...selected].filter((id) => ok.has(id)));
}

/** Drop the bookings that were emailed, so a retry sends only the rest. */
export function withoutSent(selected: ReadonlySet<string>, results: readonly SendResult[]): Set<string> {
  const next = new Set(selected);
  for (const r of results) if (r.sent) next.delete(r.bookingId);
  return next;
}

/** Split into requests the API accepts, in order. */
export function inBatches<T>(items: readonly T[], size = TICKET_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** One result for every id asked for, in order. An id the server did not answer for counts as not sent. */
export function resultsFor(ids: readonly string[], results: readonly SendResult[]): SendResult[] {
  const byId = new Map(results.map((r) => [r.bookingId, r]));
  return ids.map((id) => {
    const r = byId.get(id);
    return r ? { bookingId: id, sent: r.sent === true, ...(r.sent === true || !r.reason ? {} : { reason: r.reason }) } : { bookingId: id, sent: false, reason: "No answer for this booking. Try again." };
  });
}

export function sentCount(results: readonly SendResult[]): number {
  return results.filter((r) => r.sent).length;
}

/** The people who were not emailed, with why, for the notice. */
export function problemsOf(results: readonly SendResult[], nameOf: (bookingId: string) => string): { bookingId: string; name: string; reason: string }[] {
  return results.filter((r) => !r.sent).map((r) => ({ bookingId: r.bookingId, name: nameOf(r.bookingId), reason: r.reason ?? "The ticket could not be sent." }));
}

export function peopleText(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** Fold new results into earlier ones by booking: the latest answer wins and each booking keeps its first position. */
export function mergeResults(earlier: readonly SendResult[], latest: readonly SendResult[]): SendResult[] {
  const out = new Map<string, SendResult>();
  for (const r of earlier) out.set(r.bookingId, r);
  for (const r of latest) out.set(r.bookingId, r);
  return [...out.values()];
}
