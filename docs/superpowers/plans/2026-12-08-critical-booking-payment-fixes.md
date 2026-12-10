# Critical booking and payment fixes

**Goal:** fix three verified defects. No backend, no PayMongo, no new dependencies.

## Global Constraints

- Read AGENTS.md first: this Next.js differs from training data (docs in `node_modules/next/dist/docs/`).
- UI imports data only through `src/lib/db/repo.ts`. Business rules live in `src/lib/db/` as pure functions; refusals throw `RuleError`.
- No new dependencies. No `DB_VERSION` change. Data already saved (ids like `bk_1119`) keeps working.
- User-facing text is plain English, matching the app's tone. Follow DESIGN.md for UI.
- Write the failing test first. Do not weaken existing assertions.
- Done means `npm test`, `npm run typecheck` and `npm run lint` pass.

## Task 1: Ids stay unique across devices and stable on replay

**Problem.** `nextId` in `src/lib/db/actions.ts` is `prefix_<s.seq>`. With Supabase sharing (`sync.ts`), two devices starting from the same data both create `bk_1119`. On conflict, `adopt()` replays the loser's change (`(s) => fn(s).state` in `store.ts`) and it gets a different id (`bk_1121`), while the UI already navigated to `bk_1119`, now someone else's booking.

**Required behaviour.**
- An action run through `store.commit` gets one random salt, created once per commit. Every run of that action, including every replay, produces the same ids for the things it creates.
- Two separate commits (same or different device) never produce the same id.
- Count per prefix within one action run, so extra records created first by a nested `reconcile` (refunds, notifications) do not shift the booking id.
- Calls outside `commit` (unit tests, seed, `reconcile` from `tick`/`adopt`) keep today's `prefix_<seq>` ids. `s.seq` still increments.
- The salt is cleared even when the action throws.
- Before choosing the id format, search for code that parses, sorts or displays ids (for example anything deriving a reference number from an id) and keep it correct.

**Tests.** Two devices booking from the same data end with two distinct ids, and the loser's id returned by `commit` equals the id present after replay. A refused action leaves no salt behind.

## Task 2: Tell the user when a change is dropped during sync

**Problem.** `adopt()` in `src/lib/db/sync.ts` silently discards a pending change the newer data refuses (for example the last seat is gone). The traveler believes the request was sent.

**Required behaviour.**
- `Host` gets a way to report a dropped change, with the reason: the `RuleError` message, or a generic sentence for any other error (never show raw error internals).
- `store.ts` keeps the notices (per tab, not saved, not shared) and exposes them through `repo.ts`, with a dismiss action. Several drops must not overwrite each other.
- A banner visible on every page, for every role, says the change was not saved and why, with a dismiss button. It uses `role="alert"`, existing UI primitives and tokens, works at 360px width, and does not cover the bottom tab bar or the demo strip's controls. It renders nothing on the server and when there is no notice.

**Tests.** In `sync.test.ts`: a refused replay reports its reason once and the other pending changes still apply.

## Task 3: Refuse a reused payment reference number

**Problem.** `submitReceipt` accepts the same reference number on different bookings, so one transfer can be claimed twice.

**Required behaviour.**
- Refuse with `RuleError` when any payment with status `submitted` or `verified`, on any booking, has the same reference number. Compare ignoring case, spaces and dashes, regardless of payment method.
- A `rejected` payment's reference can be sent again.
- A reference with no letters or digits is refused as missing.
- The message tells the traveler the number is already on another payment and what to do, without revealing whose.
- The existing pay screen must show this refusal; verify it does.

**Tests.** Same number on another booking refused (also with different case, spacing, method); reuse after rejection allowed; same number for a second payment on the same booking refused.
