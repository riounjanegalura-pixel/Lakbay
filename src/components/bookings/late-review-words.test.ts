import { describe, expect, it } from "vitest";
import type { Payment, Refund } from "@/lib/db/repo";
import { lateReviewWords, refundOriginWords } from "./late-review-words";

const pay = (lateReview?: Payment["lateReview"]) => ({ id: "p1", lateReview }) as Payment;

describe("lateReviewWords", () => {
  it("says nothing when no payment is under review", () => {
    expect(lateReviewWords([pay()])).toBeNull();
  });
  it("explains a waiting review without promising a refund", () => {
    const w = lateReviewWords([pay({ cause: "lakbay_late" })])!;
    expect(w.state).toBe("waiting");
    expect(w.title).toMatch(/under review/i);
    expect(w.text).toMatch(/not promised|no refund is promised/i);
  });
  it("shows the decision and the reason afterwards", () => {
    const no = lateReviewWords([pay({ cause: "traveler_late", reviewedAt: "2026-01-01", decision: "no_refund", note: "Paid after the start" })])!;
    expect(no.state).toBe("decided");
    expect(no.text).toContain("Paid after the start");
    expect(no.title).toMatch(/no refund/i);
    const yes = lateReviewWords([pay({ cause: "lakbay_late", reviewedAt: "2026-01-01", decision: "refund_per_policy", note: "Our delay" })])!;
    expect(yes.title).toMatch(/refund/i);
    expect(yes.title).not.toMatch(/no refund/i);
    expect(yes.text).toContain("Our delay");
  });
});

describe("refundOriginWords", () => {
  it("words an admin refund as Lakbay's decision, not the traveler's request", () => {
    const w = refundOriginWords({ origin: "admin" } as Refund);
    expect(w.opened).toBe("Decided by Lakbay after a payment review");
    expect(w.reasonPrefix).toBe("");
  });
  it("keeps the organizer and traveler wording", () => {
    expect(refundOriginWords({ origin: "organizer" } as Refund)).toEqual({ opened: "Opened", reasonPrefix: "" });
    expect(refundOriginWords({ origin: "traveler" } as Refund)).toEqual({ opened: "Requested", reasonPrefix: "Your reason: " });
  });
});

import { lateClosedWords } from "./late-review-words";
describe("lateClosedWords", () => {
  const closed = (decision: "no_refund" | "refund_per_policy") => [pay({ cause: "lakbay_late", reviewedAt: "x", decision, note: "Because" })];
  it("says no refund, with the reason, and never that money is coming back", () => {
    const t = lateClosedWords(closed("no_refund"), [], 2000);
    expect(t).toMatch(/no refund/i);
    expect(t).toContain("Because");
    expect(t).not.toMatch(/refund steps/i);
  });
  it("names the refund amount for a refund per policy", () => {
    expect(lateClosedWords(closed("refund_per_policy"), [{ origin: "admin", amount: 450, status: "approved" } as Refund], 500)).toMatch(/450/);
  });
  it("is null when no review closed the booking", () => {
    expect(lateClosedWords([pay()], [], 0)).toBeNull();
  });
});
