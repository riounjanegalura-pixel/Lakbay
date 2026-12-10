# A payment checked after departure is reviewed, not refunded automatically

**Goal:** a payment that Lakbay verifies after the trip has started must follow the agency's (organizer's) refund policy and a short admin review. Today `settle` in `src/lib/db/actions.ts` cancels the booking and refunds everything in full automatically. That is wrong: refundability depends on the booking status, the payment details and why the payment is late.

**Spec:** the user's words, translated: "A payment verified after departure is not automatically refundable. First check the booking status, the payment details and the reason the payment is late. The refund follows the agency's refund policy."

## Rulings (the controller's decisions; the human can overrule them)

- Ruling: the reason for lateness is computed from data we have: `payment.submittedAt` (when the traveler sent the receipt or paid) against the trip start day (Manila). Submitted before the start day and verified on or after it = "Lakbay was late". Submitted on or after the start day = "Traveler paid late". Cost if wrong: the admin sees the wrong label; the admin's note can correct it.
- Ruling: the refund policy is the booking's own stored terms (`bookingTerms`: refundable, refundDaysBefore, processingFeePercent), judged at the time the traveler submitted (`submittedAt`) when Lakbay was late, and at the verification time when the traveler paid late. A policy that was still open at submission and is not non-refundable means the traveler gets what the policy gives: paid minus the processing fee (`refundAfterFee`). Otherwise the policy suggests no refund. Cost if wrong: money outcomes differ; the admin decides anyway.
- Ruling: Lakbay never refunds automatically here. It records a review, and an admin decides ("Refund per policy" or "No refund") with a required note. Cost: slower for the traveler.
- Ruling: the existing "receipt verified after the booking was cancelled" path (`lateReceipt`) is not part of this change. Report it, do not change it.
- Ruling: no DB_VERSION change; new fields are optional.

## Global Constraints

- Read AGENTS.md first (this Next.js differs from training data).
- UI imports data only through `src/lib/db/repo.ts`; rules are pure functions in `src/lib/db/`; refusals throw `RuleError`.
- Follow DESIGN.md and the existing admin patterns (queue cards, `ReasonDialog`, chips, `CountHeading`). One orange button per screen; no new colors or fonts; no new dependencies.
- Failing test first. Do not weaken existing assertions, except tests that assert the old automatic full refund after departure: replace those with tests of the new behaviour and say so in the report.
- Money moves nowhere: this app records decisions only. Never touch PayMongo, Brevo or Supabase; never read `.env*`.
- **Never run e2e or Playwright, in any form.** Update an e2e spec only by reading it, when a change makes it wrong.
- Done means `npm test`, `npm run typecheck`, `npm run lint` pass (the last task also `npm run build`).
- Browser checks: `npm run build`, `npx next start -p 3100` in the background, check at http://localhost:3100 (its own saved data; sign in with demo accounts), then stop that server. Leave port 3000 alone. No subagents. Never push.

## Task 1: Rules and actions

**Role:** senior backend/domain engineer.

- A pure function (name it for what it does, in `rules.ts`) that, for a booking, its package content, the payment and `now`, returns: whether the payment is late-verified, the cause ("lakbay_late" or "traveler_late"), submitted and verified times, the refund-policy outcome (`eligible` with the amount after fee, `closed`, or `non_refundable`) using `bookingTerms` and the timing rule above, and the plain-English summary pieces the UI needs.
- In `settle`: remove the automatic cancellation and full refund for a payment verified after the trip started. Instead keep the payment verified, mark it for review (optional field on `Payment`, e.g. `lateReview` with the computed cause and `reviewedAt` empty), leave the booking status as it would otherwise become, notify admins ("A payment was verified after departure and needs a decision") and tell the traveler the payment is under review (no promise of a refund). Confirmation of the booking itself follows the existing rules.
- A new action (e.g. `decideLatePayment`) in `actions.ts`, exposed through `repo.ts`: admin only; input payment id, decision `refund_per_policy | no_refund`, note required (`RuleError` if blank); `refund_per_policy` is refused outright when the policy outcome is not eligible (clear `RuleError`; ruling: the admin chooses No refund); it records an admin-origin refund through the same refund path other admin refunds use (look at how refunds are recorded and settled), writes history events and audit rows, notifies the traveler with the decision and the reason, and can only be decided once.
- Selectors for the admin UI via `repo.ts`: payments awaiting a late-payment decision with their booking view, and decided ones.
- Tests: late by Lakbay vs by the traveler, each policy outcome (non-refundable, window closed, open with processing fee), no automatic refund, decision refused for non-admin, blank note, twice.

## Task 2: Admin screen and traveler wording

**Role:** senior product UI engineer.

- `/admin/refunds` (`src/components/admin/refunds.tsx`): a "Late payments to review" section above Open when any exist, one queue card per payment showing: booking status chip, trip, traveler, payment details (kind, amount, method, reference, submitted and verified times), the computed reason for lateness in words, and the agency's refund policy outcome and amount in words. Two actions: "Refund per policy" (primary only when the policy is eligible, otherwise outlined) and "No refund", each opening the existing `ReasonDialog` with the required note. The first card follows the screen's "Next up" rule (one orange button). Decided ones appear in the closed list with the note.
- Same screen: when there are no Open refunds, show one section: a short quiet "No refunds waiting. Refunds appear here once the organizer approves them." line as the first row of the same card that lists the Closed entries (no separate heading and big empty state); with Open entries nothing changes; with neither, the full existing empty message. (Artifact mockup section 12.)
- Traveler booking page: show the "under review" status for such a payment, in words, with what happens next, without promising a refund; show the decision and reason afterwards. Use the existing booking labels/event words.
- Responsive 320 to 2560 with the same care as the rest. Update DESIGN.md.
