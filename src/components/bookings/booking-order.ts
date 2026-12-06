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

interface AgendaRow extends Orderable {
  nextAction: { kind: string; deadline?: string; waitingOn: "traveler" | "organizer" | "lakbay" | "none" };
}

/**
 * Home's "Your trips": `next` is the booking the bookings list marks "Next up" (the traveler must
 * pay or re-upload, soonest deadline first); `yours` is every other open booking waiting on the
 * traveler (a payment, a date change to answer, a review), soonest deadline first; `waiting` is
 * the open bookings waiting on the organizer. Declined, expired and cancelled bookings are left out.
 */
export function homeAgenda<T extends AgendaRow>(rows: T[]): { next: T | null; yours: T[]; waiting: T[] } {
  const open = rows.filter((v) => !TERMINAL.includes(v.booking.status));
  const mine = yourTurnFirst(open.filter((v) => v.nextAction.waitingOn === "traveler"));
  const next = mine[0] && isYourTurn(mine[0]) ? mine[0] : null;
  return {
    next,
    yours: next ? mine.slice(1) : mine,
    waiting: open.filter((v) => v.nextAction.waitingOn === "organizer" || v.nextAction.waitingOn === "lakbay"),
  };
}

/** Trips the traveler already has an open booking on, so home does not suggest them again. */
export function bookedPackageIds(rows: { booking: { status: string; packageId: string } }[]): Set<string> {
  return new Set(rows.filter((v) => !TERMINAL.includes(v.booking.status)).map((v) => v.booking.packageId));
}
