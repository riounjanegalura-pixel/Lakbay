# Lakbay Tasks A to D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the audited business-rule bugs, apply the three product decisions, add local-only E2E, CI and accurate docs.

**Architecture:** All rules stay as pure functions in `src/lib/db/` (actions.ts, rules.ts); the UI imports only from `repo.ts`. Saved data is upgraded by a new `migrate.ts`.

**Tech Stack:** Next.js 16.4.6, React 19.3, TypeScript 5, Tailwind 4, Vitest 5, Playwright (new devDependency).

**Spec:** `C:\Users\HP\OneDrive\Desktop\lakbay-master-prompt.md`

## Global Constraints

- Read `AGENTS.md`; before writing Next.js code read the matching guide in `node_modules/next/dist/docs/`.
- No new runtime dependency. The only new devDependency is `@playwright/test`.
- E2E is local only (`npm run test:e2e`): never in CI, git hooks, `npm test` or `npm run build`.
- Push checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
- UI imports data only through `src/lib/db/repo.ts`. Reuse `src/components/ui`.
- DESIGN.md: one orange button per screen; cancel/destructive actions use the outlined `danger` button, never orange; keyboard usable; works at 360, 768, 1280px.
- Light theme only. No payment gateway. Out of scope: Phase 7.
- localStorage keys `tripmate.db.v1`, `tripmate.compare.v1` do NOT change.
- Test first for every rule change. Commit per task on `fix/tasks-a-d`. Never push.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- A booking saved before this change (no `refundTerms`) must still cancel and refund (Task 1 fallback, Task 3).
- A traveler who never answers a date change must not hold a slot forever (Task 2).
- A second reschedule after the traveler accepted the first must show the accepted dates as old (Task 2).
- Releasing a seat must be refused while a receipt, refund or date change is open (Task 4).
- Corrupt or very old saved data must still load a fresh seed, never crash (Task 3).

---

### Task 1: Refund rules (A1, A3, B8, D-extra)

**Files:** Modify `src/lib/db/{types,rules,actions,repo}.ts`, `src/components/bookings/cancel-view.tsx` and any other screen showing an EXISTING booking's refund terms. Test: `src/lib/db/refunds.test.ts` (new).

**Interfaces (produces):**
- `interface RefundTerms { refundable?: boolean; refundDaysBefore?: number; refundPolicy: string }`; `Booking.refundTerms?: RefundTerms` (set by `requestBooking`; seed bookings too).
- `bookingTerms(b: Booking, c: PackageContent): PackageContent` in rules.ts, exported from repo.ts: package content with the booking's terms laid over it (fallback to `c` when `refundTerms` is undefined). `startDate` stays the package's current one.
- `refundEligibility(c, now)`: with no `refundDaysBefore`, once `now >= startOfDay(c.startDate)` returns `{ kind: "closed", deadline: <day before start> }`.

**Tests (assertions):**
- request refund, then overdue cancel → exactly 1 refund for the booking.
- open refund already `approved` + overdue cancel → still 1 refund.
- `approveRefund` where amount + other approved/recorded refunds > verified paid → throws RuleError.
- package edited to `refundable: false` and approved → the existing booking can still `requestRefund`; a new booking cannot.
- `refundDaysBefore: -5` and `1.5` → `savePackage` (draft and published) throws; `missingForPublish` lists it.
- no window, trip started → `requestRefund` throws /closed/.

- [ ] Write failing tests, run `npx vitest run src/lib/db/refunds.test.ts`, see them fail
- [ ] Implement; `cancel-view.tsx` must not print "(undefined days before departure)" when there is no window
- [ ] `npm run typecheck && npm run lint && npm test`; commit

### Task 2: Date changes and reschedules (A2, B4, B6, D14 data)

**Files:** Modify `src/lib/db/{types,rules,actions,selectors}.ts` as needed, screens that show a hold countdown or the Reschedule button. Test: `src/lib/db/dates.test.ts` (new).

**Interfaces (produces):** `interface Reschedule { at: string; oldStart: string; oldEnd: string; newStart: string; newEnd: string; reason: string }`; `Package.reschedules?: Reschedule[]` appended by `rescheduleDeparture` (old = package dates just before this move).

**Rules and tests:**
- open date change → `isOverdue` false, no overdue notice, `cancelOverdueBooking` throws.
- accept → `balanceDueDate` = package's new one, never earlier than today in Manila; `overdueNotifiedAt` cleared and `"balance-3d"` removed from `remindersSent`.
- hold does not expire in `reconcile` while the change is open AND `now < startOfDay(dateChange.newStart)`; after that it expires.
- accept → a non-null `holdExpiresAt` becomes `now + HOLD_MS`; a null one stays null.
- UI shows no running/expired countdown while the change is open.
- `rescheduleDeparture` throws once `now >= startOfDay(content.startDate)`; the UI does not offer it then.
- second move while still open keeps the first `oldStart`/`oldEnd`; after accept, uses the accepted dates.
- two moves → `reschedules.length === 2`.

- [ ] Failing tests → implement → typecheck, lint, test → commit

### Task 3: Saved-data migration (B5)

**Files:** Create `src/lib/db/migrate.ts`, `src/lib/db/migrate.test.ts`; modify `seed.ts` (`DB_VERSION = 3`), `store.ts`.

**Interfaces:** Consumes `Booking.refundTerms`. Produces `migrate(raw: unknown): DbState | null` (v3 → as is; v2 → upgraded; anything else or malformed → null). Used by every place store.ts parses saved text (load, refresh, `storage` event).

**Rules and tests:**
- v2 keeps users, bookings, messages and `sessionUserId` unchanged apart from the fields below.
- seed package ids with both `refundable` and `refundDaysBefore` unset get the seed's values; `refundPolicy` is replaced only if it equals that package's OLD seed text (see `git show 39710a8 -- src/lib/db/seed.ts`).
- user-created packages are untouched.
- every booking without `refundTerms` gets them from its (migrated) package.
- `migrate(null)`, `migrate({version: 1})`, `migrate("x")` → null.

- [ ] Failing tests → implement → typecheck, lint, test → commit

### Task 4: Give up my seat (D13) and traveler report view (B7) — agent: ui-designer

**Files:** Modify `src/lib/db/{actions,repo,phase5-selectors}.ts`, `src/components/bookings/{cancel-view,booking-detail}.tsx`, any label that describes a `cancelKind: "traveler"` booking. Test: `src/lib/db/release.test.ts`.

**Interfaces (produces):**
- `releaseSeat(state, { bookingId, travelerId, reason? }, now?)`; `repo.releaseSeat(input)`. Result: `status "cancelled"`, `cancelKind "traveler"`, no refund created, timeline logged, organizer notified.
- `travelerReports(s, bookingId): Array<{ own: true; report: Report } | { own: false; id: string; resolution: string; resolvedAt?: string }>` replacing the traveler use of `bookingReports`.

**Rules and tests:**
- allowed only: own confirmed booking, verified money > 0, `refundEligibility(bookingTerms(...))` not `eligible`, trip not started, no submitted receipt, no open refund, no open date change. One test per refusal; success frees the slots.
- organizer-filed report: absent while open; once resolved only resolution and date, never `reason`.
- UI: on the non-refundable / closed-window screen add outlined danger "Give up my seat", then a confirmation (native dialog `Sheet`) stating the paid amount will not come back and the slot is released. "Keep my booking" stays. The booking page offers the way there. History and booking page must not claim nothing was paid.

- [ ] Failing tests → implement → typecheck, lint, test, build → commit

### Task 5: Admin sees reschedules (D14 UI) — agent: ui-designer

**Files:** Modify `src/components/admin/listings.tsx`, `src/lib/db/phase5-selectors.ts`, `repo.ts`. Test: add to `src/lib/db/dates.test.ts`.

**Interfaces:** Consumes `Package.reschedules`. Produces `rescheduledListings(s): Array<{ packageId: string; name: string; brand: string; moves: Reschedule[] }>`, newest move first.

- A read-only "Rescheduled departures" section on `/admin/listings`: trip, organizer, old dates, new dates, reason, when. Hidden when empty. No orange button.

- [ ] Failing selector test → implement → typecheck, lint, test, build → commit

### Task 6: Local-only E2E

**Files:** Create `playwright.config.ts`, `e2e/*.spec.ts`; modify `package.json` (`"test:e2e": "playwright test"`), `.gitignore` (`/test-results/`, `/playwright-report/`).

- Install `@playwright/test` and the Chromium browser. `webServer`: `npm run build && npm start` on port 3123.
- Specs (sign in at `/login` by email, see README demo accounts):
  - request → organizer approves → traveler uploads receipt → organizer verifies → confirmed.
  - non-refundable package: paid traveler gives up the seat.
  - organizer reschedules → traveler sees and accepts → admin sees it under "Rescheduled departures".
  - `/`, `/trips`, one trip, `/bookings` at 360px: `scrollWidth <= clientWidth`.
- Done: `npm run test:e2e` passes; `npm test` still runs only `src/**/*.test.ts`. A real app bug found here is reported, not hidden by weakening the test.

- [ ] Write specs → run → typecheck, lint, test → commit

### Task 7: CI and docs (DevOps, C9 to C12)

**Files:** Create `.github/workflows/ci.yml`; modify `README.md`, `PRODUCT.md`, `DESIGN.md`, `src/lib/db/types.ts`, `package.json`, `package-lock.json`, `.claude/agents/ui-designer.md`.

- CI on `pull_request` and `push` to `main` and `master`: Node 24, `npm ci`, typecheck, lint, test, build. No e2e, no browser download, no deploy.
- README/PRODUCT: a reschedule goes live at once and notifies the admin; other published date edits still need approval. Document refund terms (kept per booking), give up my seat, paused hold, reschedule history, `npm run test:e2e` (local only). Verify each statement against code.
- types.ts channel comment must match actions.ts (`group:<packageId>`, `dm:...`).
- Rename `tripmate` → `lakbay` in package.json, lock `name`, ui-designer.md (point it to DESIGN.md and PRODUCT.md instead of the missing build prompt file and "section 0"). Keep storage keys.

- [ ] Implement → typecheck, lint, test, build → commit
