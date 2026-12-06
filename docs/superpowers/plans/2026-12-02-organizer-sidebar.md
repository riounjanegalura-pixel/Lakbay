# Sidebar account, no header bar, calmer dashboards: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the signed-in person's identity and notifications out of the desktop header bar into the sidebar, remove duplicated and empty-state clutter from the dashboards, as shown in the approved design.

**Architecture:** All changes are in the UI shell and screens. The shell is `src/components/shell/app-shell.tsx` plus `app-sidebar.tsx` (shadcn `Sidebar`, already in the project). No business rule changes.

**Tech Stack:** Next.js 16.4.6 (App Router), React 19.3, Tailwind 4, shadcn/ui components under `src/components/shadcn/` (sidebar, dropdown-menu, tooltip, separator, sheet already present), Vitest, Playwright (local only).

**Spec:** the design artifact https://claude.ai/artifact/VXu443Q2Xm8igmJ4eocssB (6 artboards) and the owner's go-ahead in this conversation. Decisions taken from it:
- The account button sits at the sidebar **footer** (not the top).
- Packages and Departures both stay; the slots bar leaves the Packages cards.
- No new dependency. The account menu uses the existing `dropdown-menu`; the initials tile is plain markup (no Avatar component).

## Global Constraints

- Read `AGENTS.md`; read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code.
- No new dependency. Light theme only. Tokens and look from `DESIGN.md` / `src/app/globals.css`; reuse `src/components/ui`.
- One orange button per screen; destructive actions (Sign out) are never orange.
- Every state has a word or icon, not colour alone. Keyboard-only use works; focus is visible and never hidden.
- Works at 360, 768 and 1280px with no horizontal page scroll. Reduced motion respected.
- UI imports data only through `src/lib/db/repo.ts`. Do not change `src/lib/db/` business rules.
- localStorage keys unchanged. Phone bottom tab bar behaviour unchanged except where stated.
- E2E (`npm run test:e2e`) is local only: never in CI, hooks, `npm test` or build.
- This branch is based on a WIP commit (`7ca4ddb`) holding unreviewed work by someone else (MUI theme, joiner-first screens, shadcn sidebar). Do not rewrite, revert or "fix" files outside this plan's scope.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

- Sign out must still be reachable by keyboard on desktop (open the account menu with Enter or Space, arrows, Escape returns focus) and on phones (More sheet).
- An organizer who is not yet verified must not be shown "Verified organizer".
- Roles with no `/notifications` nav item (organizer, admin) must keep a way to open notifications on desktop and phone; travelers must not get two Notifications entries.
- Collapsed rail: every icon still has an accessible name and the unread counts are still announced.
- A queue that has something waiting must stay visible when its siblings are zero, and the orange button must still go to the most urgent queue.

---

### Task 1: Sidebar account, notifications and phone header

**Files:**
- Modify: `src/components/shell/app-shell.tsx`, `src/components/shell/app-sidebar.tsx`, `src/components/shell/nav.ts` (only if needed), `src/app/shell.css` / `src/app/globals.css` (only to delete or adjust rules this task makes dead)
- Create: `src/components/shell/account-menu.tsx`
- Test: `src/components/shell/account-menu.test.ts` for any pure helper you extract (for example `accountLine(role, organizer)`)

**Interfaces (produces):**
- `AccountMenu({ user, role, organizer, onSignOut, collapsedAware })` rendered in the sidebar footer. Expanded: initials tile, name, second line (organizer: the business name; others: the role label), a chevron-up-down icon. Collapsed: only the tile, with the name and role as its tooltip and accessible name.
- Menu items in order: Profile (`/profile`), Business settings (`/organizer/settings`, organizers only), Help (`/help`), a separator, Sign out (danger tone, calls `onSignOut`).
- An organizer whose `verification === "verified"` shows a check icon and the words "Verified organizer" under the button and at the top of the menu. Any other state shows nothing (not even for "pending").
- A Notifications row at the top of the sidebar content for roles whose `NAV[role]` has no `/notifications` item (organizer, admin): bell icon, the label "Notifications", the unread count badge, it opens the existing `NotificationSheet`. Collapsed: icon with the badge on it and a tooltip. Travelers keep their existing nav item only.

**Required changes:**
- Remove the desktop `MainHeader` (date, bell, `SignedInAs`) and the code only it used (`TodayDate`, `SignedInAs`), keeping `BellButton` where still used (phone header).
- Sidebar footer: replace the stacked Profile, Settings, Sign out rows with `AccountMenu`.
- Collapsed rail: no group labels. Put a `SidebarSeparator` between groups instead. Open sidebar keeps the group labels.
- Page footer: for a signed-in person remove the Help, Profile and Sign out links; keep the two sample-data/no-money lines. Signed-out footer stays as it is.
- Phone header (below 768px): organizer shows the logo mark and the business name (truncating) with the bell; traveler and admin unchanged. In the "More" sheet add the same identity block at the top (tile, name, business or role, Verified when true, linking to `/profile`). The More sheet keeps its list and its Sign out button.
- Keep `aria-current="page"`, the unread screen reader words, and the saved collapsed/expanded choice working.

- [ ] Write the failing unit test for the pure helper(s), run it, see it fail
- [ ] Implement; keep files focused (the account button in its own file)
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; commit

### Task 2: Calmer dashboards and sections

**Files:**
- Modify: `src/components/organizer/overview.tsx`, `src/components/admin/overview.tsx`, `src/components/organizer/requests.tsx`, `src/components/organizer/packages.tsx`, plus `src/components/organizer/kit.tsx` only if `PageHead` needs a subtitle slot change
- Create: `src/components/organizer/queue-rules.ts` + `queue-rules.test.ts`
- Test: `src/components/organizer/queue-rules.test.ts`

**Interfaces (produces):**
- `visibleQueues<T extends { count: number }>(queues: T[]): { shown: T[]; quiet: T[] }`: `shown` = those with `count > 0` in the given order, `quiet` = the rest. Used by both overviews.

**Required changes:**
- Organizer overview: remove the business-name subtitle under "Overview". Add a small mono date line under the title (Asia/Manila, same format the old header used, follows the demo clock via `useNow`; render nothing until the clock is ready so there is no hydration mismatch).
- "Waiting on you": render tiles only for `shown`. For `quiet`, one muted line with a check icon: "Refund requests and overdue balances: nothing waiting." (names built from the quiet queues' labels, joined in plain words). When `shown` is empty: one calm line "You are all caught up. Nothing is waiting on you." The orange primary action rules in `overview.tsx` stay exactly as they are.
- Replace the "Packages in progress" side column with one line under Upcoming departures: "N package(s) in admin review, M draft(s)." with a link "Open packages"; omit a part that is zero (both zero: omit the line). Upcoming departures then uses the full content width. Keep the "New package" secondary button only where the current code shows it.
- Admin overview: same `visibleQueues` rule and wording; same date line under its title. Do not otherwise change admin.
- Requests empty state: keep the page intro sentence; shorten the empty card to "No requests waiting." with its existing "See your departures" button.
- Packages cards: remove the slots meter and its "N of M slots taken" line; keep status chips, edit/joiners/duplicate actions. Departures page unchanged.

- [ ] Write the failing unit test for `visibleQueues` (order kept, zero hidden, all zero, none), run, see it fail
- [ ] Implement screens
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`; commit

### Task 3: Local E2E, docs, closeout

**Files:** Modify `e2e/helpers.ts` and any spec asserting removed UI; `DESIGN.md`; `README.md` only if it describes the removed header or footer links. Create `e2e/sidebar.spec.ts`.

- E2E `signInAs` currently looks for a "Sign out" button: it must open the account menu first on desktop (and use the More sheet at phone width if the helper is used there). Keep all 4 existing specs passing.
- New spec `e2e/sidebar.spec.ts` (Marco, organizer): after sign-in on a 1440 viewport there is no desktop header bar; the sidebar shows "Tabing Dagat Trips" and "Marco Villanueva"; opening the account menu by keyboard shows Profile, Business settings, Help and Sign out and Escape returns focus to the button; the Overview shows no business-name subtitle and no tile that reads "0".
- DESIGN.md: update the "Layout and shell" section (no header bar; account button; Notifications row; collapsed rail separators; footer lines) and the "Organizer side" overview paragraph (tiles only above zero, caught-up line, packages line). State only what the code does.
- Run `npm run test:e2e` (local), then typecheck, lint, test, build.

- [ ] Update specs and helpers, run e2e, fix real failures in the app (not by weakening assertions)
- [ ] Docs; commit
