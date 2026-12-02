/** What the traveler must do to keep a pending booking moving. */
export const TRAVELER_ACTS = ["pay", "reupload", "pay_balance"] as const;

interface Orderable {
  booking: { status: string };
  nextAction: { kind: string; deadline?: string };
}

const TERMINAL = ["declined", "expired", "cancelled"];

/** True when the booking is waiting on the traveler to pay or re-upload a receipt. */
export function isYourTurn(v: Orderable): boolean {
  return !TERMINAL.includes(v.booking.status) && (TRAVELER_ACTS as readonly string[]).includes(v.nextAction.kind);
}

/**
 * Bookings that need the traveler first, soonest deadline first (no deadline last); everything
 * else keeps its order after them. Stable, so the list never reshuffles for no reason.
 */
export function yourTurnFirst<T extends Orderable>(rows: T[]): T[] {
  const mine = rows.filter(isYourTurn);
  const rest = rows.filter((v) => !isYourTurn(v));
  // Deadlines come as "...Z" (toISOString) and "YYYY-MM-DDT23:59:59+08:00", so compare instants,
  // not text. No deadline (or an unreadable one) sorts last.
  const due = (v: T) => {
    const t = v.nextAction.deadline ? Date.parse(v.nextAction.deadline) : NaN;
    return Number.isNaN(t) ? Infinity : t;
  };
  const byDue = (a: T, b: T) => {
    const da = due(a);
    const db = due(b);
    return da === db ? 0 : da < db ? -1 : 1;
  };
  return [...[...mine].sort(byDue), ...rest];
}
