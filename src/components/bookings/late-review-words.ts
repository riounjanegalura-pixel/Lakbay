import type { Payment, Refund } from "@/lib/db/repo";

export interface LateReviewWords {
  state: "waiting" | "decided";
  title: string;
  text: string;
  note?: string;
}

/** The traveler's words for a payment Lakbay checked after departure: waiting, then the decision and reason. */
export function lateReviewWords(payments: Payment[], closesOnDecision = false): LateReviewWords | null {
  const reviewed = payments.filter((p) => p.lateReview);
  if (reviewed.length === 0) return null;
  const waiting = reviewed.some((p) => !p.lateReview!.reviewedAt);
  if (waiting)
    return {
      state: "waiting",
      title: "Your payment is under review",
      text: `Lakbay checked your payment after the trip had started, so Lakbay is reviewing it against the agency's refund policy. ${
        closesOnDecision
          ? "Your booking was not fully paid when the trip started, so it closes once Lakbay decides."
          : "Your booking stays as it is meanwhile."
      } We will post the decision and the reason here. No refund is promised.`,
    };
  const done = [...reviewed].sort((a, b) => (b.lateReview!.reviewedAt ?? "").localeCompare(a.lateReview!.reviewedAt ?? ""))[0].lateReview!;
  const note = done.note ?? "";
  if (done.decision === "refund_full")
    return { state: "decided", title: "Review decided: full refund", text: `Lakbay's reason: ${note} The refund is listed under Refunds below.`, note };
  return done.decision === "refund_per_policy"
    ? { state: "decided", title: "Review decided: refund per the agency's policy", text: `Lakbay's reason: ${note} The refund is listed under Refunds below.`, note }
    : { state: "decided", title: "Review decided: no refund", text: `Lakbay's reason: ${note}`, note };
}

/** How a refund reads on the traveler's page, by who opened it. */
export function refundOriginWords(r: Pick<Refund, "origin">): { opened: string; reasonPrefix: string } {
  // Lakbay's own decision after a payment review: its note is shown once with the review, not on every refund line.
  if (r.origin === "admin") return { opened: "Decided by Lakbay after a payment review", reasonPrefix: "" };
  if (r.origin === "organizer") return { opened: "Opened", reasonPrefix: "" };
  return { opened: "Requested", reasonPrefix: "Your reason: " };
}

/** The decision note of a booking closed by a late-payment review, if any. */
export function lateReviewClosedNote(payments: Payment[]): string | null {
  return payments.find((p) => p.lateReview?.reviewedAt)?.lateReview?.note ?? null;
}

/**
 * A booking closed by a late-payment review: what happened to the money, by decision. Null when no review decided it.
 * `withNote` false leaves Lakbay's reason out, for places on a page that already show it.
 */
export function lateClosedWords(payments: Payment[], refunds: Refund[], paid: number, withNote = true): string | null {
  const lr = payments.find((p) => p.lateReview?.reviewedAt)?.lateReview;
  if (!lr) return null;
  const peso = (n: number) => `₱${n.toLocaleString("en-PH")}`;
  const reason = withNote ? ` Lakbay's reason: ${lr.note ?? ""}` : "";
  if (lr.decision === "refund_per_policy") {
    const r = refunds.find((x) => x.origin === "admin" && x.status !== "rejected");
    return `Lakbay reviewed a payment checked after the trip started and decided a refund per the agency's policy${r ? ` of ${peso(r.amount)}` : ""}.${reason}`;
  }
  if (lr.decision === "refund_full") return `Lakbay reviewed a payment checked after the trip started and decided a full refund.${reason}`;
  return `Lakbay reviewed a payment checked after the trip started and decided no refund${paid > 0 ? `, so the ${peso(paid)} you paid stays with the agency` : ""}.${reason}`;
}

/** The traveler's refund page: a refund they asked for reads as their request; Lakbay's own decision reads as Lakbay's. */
export function refundPageWords(r: Pick<Refund, "origin" | "reason" | "decisionNote">): { title: string; amountLabel: string; line: string } {
  if (r.origin === "admin")
    return { title: "Refund", amountLabel: "to refund", line: `Decided by Lakbay after a payment review. Lakbay's reason: ${r.decisionNote ?? r.reason}` };
  if (r.origin === "organizer") return { title: "Refund", amountLabel: "to refund", line: `Reason: ${r.reason}` };
  return { title: "Refund request", amountLabel: "requested", line: `Your reason: ${r.reason}` };
}
