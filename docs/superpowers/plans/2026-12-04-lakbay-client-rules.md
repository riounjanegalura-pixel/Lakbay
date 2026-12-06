# Lakbay Client Rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the client's money, refund and trip rules to the Lakbay prototype and remove walk-ins.

**Architecture:** All rules live in the pure data layer (`src/lib/db/rules.ts`, `actions.ts`); screens import only through `repo.ts`. New data is optional fields, so one migration (DB_VERSION 4, Task 1) is enough.

**Tech Stack:** Next.js 16.4 App Router, React 19, TypeScript, Tailwind v4, Vitest, Playwright, optional Supabase sync.

**Spec:** `docs/superpowers/specs/2026-12-04-lakbay-rules-design.md` (rule numbers below refer to it)

## Global Constraints
- Read `AGENTS.md` and the matching guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Start from branch `wip/refund-gcash`; work on `feat/client-rules`. **Never push to `master`** (it deploys).
- **Run and test with no `NEXT_PUBLIC_SUPABASE_*` values.** The owner's and client's sites share one database; DB_VERSION 4 data makes their older app stop syncing. Merging is the owner's call.
- Screens import data only from `@/lib/db/repo`. Rule refusals are `RuleError` with text fit to show.
- Every action takes `now = nowOf(state)` as its last argument, like the existing ones. Dates are Manila calendar dates.
- Money is whole pesos; percentages round with `Math.round`. No real money moves: copy says "recorded".
- New UI reuses `src/components/ui/*` and `DESIGN.md`; no new dependencies.
- Per task: failing test first, then code, then `npm run typecheck && npm run lint && npm test`, then one commit.
- `npm run build && npm run test:e2e` after Tasks 1, 7, 8 and 10. Update an e2e spec only where a rule changed the flow.

## Review Focus
- Underpayment, then a second receipt for the remainder: totals add up, confirmed exactly once.
- Overpayment: `verifyReceipt` refuses an amount above what was asked.
- Cancel and release racing: a booking with an open refund cannot be released; a released one cannot be released again.
- Saved version-3 data with walk-in bookings: loads, seats freed, nothing else lost.
- A booking made 20 days before departure: no down-payment option, release waits for the refund window.

---

### Task 1: Remove walk-ins, move to DB_VERSION 4 (rule 19)

**Files:** Delete `src/components/organizer/walk-in.tsx`. Modify `src/lib/db/{actions,repo,types,seed,migrate,organizer-selectors,phase5-selectors,planning}.ts`, `src/components/organizer/{departures,announcements,manifest}.tsx`, `src/components/demo/index.tsx`. Split `src/lib/db/walkin-swap.test.ts` into `swap-checkin.test.ts`; rename `e2e/walkin-swap.spec.ts` to `swap-checkin.spec.ts`.

**Removes:** `addWalkInBooking`, `recordWalkInPayment`, `cancelWalkInBooking`, `ownWalkIn`, `cashPayment`, `WalkInInput`, `WALK_IN`, `Booking.walkIn`. Keep swap and check-in. Keep `"cash"` in `PaymentMethod` only if still referenced.

- [ ] Test in `migrate.test.ts`, "version 3 walk-in bookings are dropped": build a v3 state with one booking carrying `walkIn: { phone: "09171234567" }` plus its payment and refund; assert `migrate(raw)!.version === 4`, that booking, payment and refund are gone, all other bookings are unchanged.
- [ ] Implement `fromV3(s: DbState): DbState` in `migrate.ts`, chain v2 → v3 → v4, set `DB_VERSION = 4`.
- [ ] Remove the code and screens above; move the swap and check-in tests across unchanged.
- [ ] Verify `git grep -niE "walk.?in" src e2e` shows only the migration and its test. Commit `Remove walk-in bookings`.

### Task 2: Finish the refund GCash number (rule 11)

Already done: `Booking.refundGcash`, `gcashNumber(input): string | null` in `rules.ts`, the form field, display on the organizer refund card, `refund-number.test.ts`.

**Files:** Modify `src/lib/db/selectors.ts`, `src/components/bookings/book-request.tsx`.

**Produces:** `lastRefundGcash(s: DbState, travelerId: string): string | undefined` (newest booking that has one).

- [ ] Test: after two bookings with different numbers it returns the newer; none returns `undefined`.
- [ ] Implement, export through `repo`, prefill the field with `lastRefundGcash(...) ?? user.phone`. Commit `Prefill the refund GCash number`.

### Task 3: Booking rules (rules 4, 13, 17, 18, 20, 24, 25, 26)

**Files:** Modify `rules.ts`, `actions.ts`, `types.ts`, `components/bookings/{book-request,booking-detail}.tsx`. Test: new `client-rules.test.ts`.

**Produces:** `BALANCE_DAYS = 30`; `balanceDueFor(c: PackageContent): string` = the earlier of `c.balanceDueDate` and `startDate − 30 days`; `minimumStatus(pkg, bookings, payments)`; `Payment.staleNotifiedAt?: string`.

- [ ] Tests:
  - "booker under 18 is refused": birth date making them 17 today throws `/18/`; a younger **second** joiner is accepted.
  - "balance is due 30 days before departure": booking's `balanceDueDate === balanceDueFor(c)`; 20 days before departure, `plan: "down_plus_balance"` throws `/Pay in full/`.
  - "no approval from departure day": `approveBooking` at `startOfDay(startDate)` throws; one millisecond earlier succeeds.
  - "swap closes 3 days before": `swapRefusal` is null through `endOfDay(start − 3)`, a message after.
  - "unpaid seats do not count to the minimum": a pending booking leaves `taken === 0`; a verified one counts; a `seatsKept` one counts.
  - "meeting point or call time change notifies": each active booking's traveler gets one notification, whether the change goes live in `savePackage` or `approvePackage`.
  - "unchecked receipt on departure day": `reconcile` notifies each admin once, not twice.
- [ ] Implement. Publishing (`missingForPublish`) also rejects a `balanceDueDate` later than `start − 30`. Update seed dates to satisfy it.
- [ ] Add rule 25's sentence verbatim to the open date-change notice in `booking-detail.tsx`. Commit `Apply the client's booking rules`.

### Task 4: Same-person bookings and close-trip warning (rules 14, 15)

**Files:** Modify `selectors.ts`, `actions.ts`, `repo.ts`, `book-request.tsx`, `components/organizer/{requests,manifest}.tsx`.

**Produces:** `otherBookingsSameTrip(s, bookingId): Booking[]`; `closeTrips(s, travelerId, packageId): TripView[]` (active bookings of **other** packages: pending, awaiting_payment, confirmed); `RequestBookingInput.acknowledgedCloseTrips?: boolean`.

- [ ] Tests: trip Dec 5–7 against one starting Dec 8 is listed, starting Dec 10 is listed, Dec 11 is not; overlap is listed; a second booking of the same trip is not "close" and appears in `otherBookingsSameTrip`; requesting with close trips and no acknowledgement throws.
- [ ] Implement. Form shows the trips and a required checkbox: "These trips are very close. Lakbay is not responsible if I miss one." Organizer screens show a "Same person" chip. Commit `Warn about close trips and mark repeat bookers`.

### Task 5: Child and infant prices (rule 16)

**Files:** Modify `types.ts`, `rules.ts`, `actions.ts`, `components/organizer/editor.tsx`, `book-request.tsx`, `booking-detail.tsx`.

**Produces:** `PackageContent.childPricePerSeat?`, `infantPricePerSeat?`; `Booking.seatPrices?: number[]`; `seatPrice(c, birthdate): number` (age **on the start date**: under 3 infant, 3–11 child, else adult; unset price = adult). `bookingTotal` sums `seatPrices` when present; `bookingDown` sums `min(downPaymentPerSeat, seatPrice)`.

- [ ] Tests: price 2000/child 1500/infant 500 for ages 30, 8, 1 totals 4000; unset child price charges 2000; a swap into a different price band is refused with `/price/`.
- [ ] Implement; check every place that multiplies `pricePerSeat * seats` (`git grep -n "pricePerSeat \*" src`). Commit `Add optional child and infant prices`.

### Task 6: Suspension, trip removal, report outcomes (rules 22, 23)

**Files:** Modify `types.ts`, `actions.ts`, `selectors.ts`, `repo.ts`, `components/admin/{organizers,listings,reports}.tsx`.

**Produces:** `Organizer.suspended?: { at: string; reason: string }`; `setOrganizerSuspended(s, { adminId, organizerId, suspended, reason })`; `removeTrip(s, { adminId, packageId, reason })` (same booking effects as `cancelDeparture`; share one helper); `resolveReport` input gains `outcome: "note" | "refund" | "warn" | "suspend"`.

- [ ] Tests: a suspended organizer's trips leave `publishedTrips`, new requests and approvals throw, existing confirmed bookings stay; `removeTrip` opens full refunds; outcome `"refund"` opens a refund for the unrefunded amount; `"suspend"` suspends; non-admins are refused.
- [ ] Implement; admin buttons require a reason. Commit `Let the admin suspend organizers and remove trips`.

### Task 7: Lakbay holds the money (rules 1, 2, 3)

**Files:** Modify `types.ts`, `rules.ts`, `actions.ts`, `repo.ts`, `organizer-selectors.ts`, `components/bookings/{pay-view,receipt-upload}.tsx`, `components/organizer/receipts.tsx` (becomes read-only), `src/app/page` copy under `(traveler)`; create `components/admin/receipts.tsx`, `components/admin/payouts.tsx` and routes `src/app/admin/{receipts,payouts}/page.tsx` plus their nav entries.

**Produces:**
- `LAKBAY_CUT = 0.10`; `LAKBAY_GCASH = "0900 000 0000"` (demo placeholder shown on the pay screen)
- `Payment.referenceNumber?: string` (required on new submissions)
- `verifyReceipt(s, { paymentId, adminId, amountReceived })`, `rejectReceipt(s, { paymentId, adminId, reason })`
- `Booking.release?: { at: string; amount: number; cut: number }`
- `releaseDate(b, c): string` = later of `b.balanceDueDate` and the refund window's last day (non-refundable: balance date; no day limit: day before start)
- `canRelease(s, bookingId, now): boolean`; `releasePayout(s, { adminId, bookingId })`

- [ ] Tests:
  - organizer calling `verifyReceipt` is refused; admin succeeds.
  - asked 1000, received 700: payment amount 700, booking still `awaiting_payment`, a new 24-hour hold, next required amount 300; verifying 300 confirms.
  - `amountReceived` 1200 on 1000 asked throws.
  - release refused before `releaseDate` ends, when not fully paid on an active booking, with an open refund, and twice.
  - release of 2000 records `amount 1800`, `cut 200`.
  - a cancelled booking that kept money (fee or given-up seat) can release it minus 10%.
- [ ] Implement. Release is an admin button that only records. Replace "pay the organizer" and "Lakbay never takes your money" copy (`git grep -niE "pay the organizer|never (takes|moves|processes)" src`). Commit `Hold payments with Lakbay and release them to organizers`.

### Task 8: Two-step refunds, fee, proof (rules 5–10)

**Files:** Modify `types.ts`, `rules.ts`, `actions.ts`, `repo.ts`, `components/organizer/{editor,refunds}.tsx`, `components/bookings/{cancel-view,booking-detail,refund-chip}.tsx`; create `components/bookings/refund-steps.tsx`, `components/admin/refunds.tsx`, `src/app/admin/refunds/page.tsx`.

**Produces:**
- `RefundStatus` adds `"organizer_approved"`; `Refund.rejectedBy?: "organizer" | "admin"`, `Refund.reference?: string`
- `PackageContent.processingFeePercent?: number` (integer 0–100, default 10), copied into `RefundTerms`
- `refundAfterFee(paid: number, percent: number): number`
- `approveRefund(s, { refundId, actorId })`: organizer moves `requested → organizer_approved`; admin moves `organizer_approved → approved`. No amount override.
- `rejectRefund(s, { refundId, actorId, reason })`: sets `rejectedBy`
- `refundSender(b): "organizer" | "admin"` = `b.release ? "organizer" : "admin"`
- `recordRefund(s, { refundId, actorId, reference })`: only the sender; reference required
- Wherever code treats `requested | approved` as "open", include `organizer_approved`.

- [ ] Tests:
  - paid 2000, traveler cancels in window: refund amount 1800.
  - paid down 500, overdue cancel: refund amount 450, status `requested`.
  - organizer cancels trip: amount = everything paid, status `organizer_approved`; same when new dates are declined.
  - admin cannot approve a `requested` refund; organizer cannot give the final approval.
  - organizer rejects: `rejectedBy "organizer"` and the traveler sees that reason.
  - after release only the organizer can record; before release only the admin; empty reference throws.
  - gave up a seat, then organizer cancels: refund of everything paid.
- [ ] Implement. `RefundSteps` renders `Requested → Organizer approved → Lakbay approved → Money sent`, marking done, current and rejected (with who). Show it on the traveler booking page and both refund queues. Admin queue shows the refund GCash number. Cancel screen shows paid, fee and amount back before submitting. Commit `Add two-step refunds with fee and proof`.

### Task 9: Refund or travel fund when too few joiners (rule 12)

**Files:** Modify `types.ts`, `actions.ts`, `selectors.ts`, `repo.ts`, `booking-detail.tsx`, `book-request.tsx`.

**Produces:** `DateChange.cause?: "minimum"` (set when rescheduling while the minimum is not reached); `TravelFund { id; travelerId; organizerId; amount; expiresOn: string; sourceBookingId }`; `DbState.travelFunds?: TravelFund[]`; `respondToDateChange` input gains `choice?: "refund" | "fund"`; `fundsFor(s, travelerId, organizerId, now): TravelFund[]`; `RequestBookingInput.useFundId?: string`; `PaymentMethod` adds `"fund"`.

- [ ] Tests:
  - declining a `"minimum"` move on a non-refundable package with `choice "refund"` refunds 100%.
  - `choice "fund"` creates a fund for the amount paid, `expiresOn` = today + 365 days, and opens no refund.
  - the fund is offered only for that organizer and not after it expires.
  - booking with a fund records a verified `"fund"` payment up to the total; the rest stays in the fund.
  - a released booking offers refund only.
- [ ] Implement. Commit `Offer a refund or travel fund when a trip is moved`.

### Task 10: Docs, end-to-end, hand back

**Files:** Modify `README.md` (rules, walkthrough, limits: money is recorded only), `PRODUCT.md`; update e2e specs for admin receipt checks and two-step refunds.

- [ ] Walk the README flow in a real browser at 360px and desktop; fix what breaks.
- [ ] Run `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e`; all pass.
- [ ] Commit `Document the new rules`, push `feat/client-rules`, open a PR to `master`. **Do not merge.** List anything skipped or assumed in the PR text.
