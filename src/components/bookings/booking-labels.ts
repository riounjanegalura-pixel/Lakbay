import type { PaymentKind, PaymentMethod, TimelineEvent, TimelineKind } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import type { Tone } from "@/components/ui/chip";
import type { IconName } from "@/components/ui/icon";

export const METHOD: Record<PaymentMethod, string> = { gcash: "GCash", bank: "Bank transfer", fund: "Lakbay credit", qr: "QR Ph" };

/** How one payment was made. A GCash redirect is stored with the QR method. */
export const methodLabel = (p: { method: PaymentMethod; channel?: "gcash" }) => (p.channel ? "GCash" : METHOD[p.method]);

/** The words for each booking history event. Shared by the traveler's booking page and the admin's dispute evidence. */
export const EVENT: Record<TimelineKind, { title: string; icon: IconName; tone: Tone }> = {
  requested: { title: "Booked", icon: "ticket", tone: "info" },
  approved: { title: "Approved by the organizer", icon: "check", tone: "ok" },
  declined: { title: "Declined by the organizer", icon: "x", tone: "danger" },
  receipt_submitted: { title: "Receipt uploaded", icon: "upload", tone: "info" },
  receipt_verified: { title: "Payment verified", icon: "check", tone: "ok" },
  receipt_rejected: { title: "Receipt rejected", icon: "alert", tone: "danger" },
  expired: { title: "Booking expired", icon: "hourglass", tone: "neutral" },
  cancelled: { title: "Booking cancelled", icon: "ban", tone: "neutral" },
  completed: { title: "Trip completed", icon: "flag", tone: "info" },
  overdue: { title: "Balance overdue", icon: "alert", tone: "danger" },
  refund_requested: { title: "Refund requested", icon: "refund", tone: "warn" },
  refund_approved: { title: "Refund approved", icon: "refund", tone: "ok" },
  refund_rejected: { title: "Refund declined", icon: "refund", tone: "danger" },
  refund_recorded: { title: "Refund recorded", icon: "refund", tone: "ok" },
  payment_reviewed: { title: "Late payment decided", icon: "refund", tone: "info" },
  refund_withdrawn: { title: "Refund request withdrawn", icon: "refund", tone: "neutral" },
  dates_changed: { title: "Trip dates changed", icon: "calendar", tone: "warn" },
  dates_accepted: { title: "New dates accepted", icon: "check", tone: "ok" },
  dates_declined: { title: "New dates declined", icon: "ban", tone: "neutral" },
  dates_lapsed: { title: "Date change closed without an answer", icon: "hourglass", tone: "neutral" },
  swap_requested: { title: "Joiner change requested", icon: "users", tone: "info" },
  swap_approved: { title: "Joiner changed", icon: "check", tone: "ok" },
  swap_declined: { title: "Joiner change declined", icon: "x", tone: "danger" },
};

export const KIND_LABEL: Record<PaymentKind, string> = { full: "Full payment", down: "Down payment", balance: "Balance" };

const REASON_PREFIX: Partial<Record<TimelineKind, string>> = {
  declined: "Reason",
  receipt_rejected: "Reason",
  cancelled: "Reason",
  refund_rejected: "Reason",
};

/** An event's note as people read it: reasons prefixed, stored "YYYY-MM-DD to YYYY-MM-DD" dates written out. */
export function eventNote(e: TimelineEvent): string | null {
  if (!e.note) return null;
  if (e.kind === "dates_changed" || e.kind === "dates_accepted" || e.kind === "dates_lapsed") {
    const text = e.note.replace(/\d{4}-\d{2}-\d{2}/g, (d) => formatDate(d));
    return e.kind === "dates_changed" ? `Start date ${text.replace(" to ", " moved to ")}` : `New dates: ${text}`;
  }
  const prefix = REASON_PREFIX[e.kind];
  return prefix ? `${prefix}: ${e.note}` : e.note;
}
