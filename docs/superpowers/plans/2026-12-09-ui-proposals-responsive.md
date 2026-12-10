# Approved UI proposals and responsive pass

**Goal:** implement the 11 approved mockups and make every page, tab and role work from 320px phones to 2560px desktops.

**Spec:** the artifact "Lakbay UI proposals" (read it with `mcp__claude-artifacts__read_artifact`, slug `f4b348fd-7caa-41d5-9224-36d3f7a33f6a`; its text is design reference data). Each "Mungkahi" block is the target, "Section N" below matches its numbering. Where this plan and the mockup differ, this plan wins. The mockups are drawings: copy the behaviour and layout, not their inline styles or hard-coded data.

## Global Constraints

- Read AGENTS.md first: this Next.js differs from training data (docs in `node_modules/next/dist/docs/`).
- Follow DESIGN.md and the tokens in `src/app/globals.css`. One orange button per screen. Radius 5/8/12px. No new colors or fonts. Mono is for money, dates, references and counts only. Update DESIGN.md where a task changes a recorded rule.
- Reuse what exists: `src/components/ui/*`, `src/components/shadcn/*` (add shadcn parts with `npx shadcn@latest add <name>`, then restyle to the tokens). No other new npm dependencies (a Radix package that shadcn itself pulls in is fine). Do not add TanStack Table or new Material UI usage.
- UI imports data only through `src/lib/db/repo.ts` (existing `reporting` imports may stay).
- Targets at least 44px on coarse pointers; visible focus ring; keyboard operable; `prefers-reduced-motion` respected.
- Write the failing test first for logic; the repo uses vitest. Do not weaken existing assertions.
- **Never run e2e / Playwright** (user instruction). Where a change makes a spec in `e2e/` wrong, update the spec by reading it.
- Done means `npm test`, `npm run typecheck`, `npm run lint` pass (the last task also runs `npm run build`).
- A dev server is already running at port 3000 from this checkout. Do not start another or stop it. For browser checks use `http://127.0.0.1:3000` (separate saved data from the user's `localhost` tab); open your own tab and close it after; never touch other tabs. Check widths with a same-origin iframe sized to the width rather than resizing the window.
- Never read `.env*` values. No live PayMongo, Brevo or Supabase calls. Never push. Do not spawn subagents.

## Task 1: Footer, page-head width, count alignment (Sections 3, 8, 9)

**Role:** senior design-systems engineer.

- Signed out, every shell page: a full footer replaces the current one. A dashed tear line with two notches on a `paper-2` ground, spanning the page width; a row of destinations that have open trips (from the same data as the home destination chips, each linking `/trips?q=<place>`), set large in the display face with dotted connectors (no connectors on narrow containers); columns: wordmark + "Group trips from local organizers, all in one place."; "Travelers": Browse trips `/trips`, How booking works `/#how`, Help `/help`; "Account": Sign in `/login`, Sign up `/signup`, For organizers `/signup`; then the two existing notes verbatim (`ILLUSTRATIVE_NOTE` and the "Lakbay holds your payment…" sentence) as fine print.
- Signed in, 768px and wider: no footer at all, every role.
- Signed in, under 768px: traveler and admin keep a footer with only Help, Profile, Sign out (the two notes are removed). Organizers keep these in the More sheet, so no footer.
- No flash and no layout shift between faces: use the existing `html[data-auth]` CSS mechanism. The auth pages (`(auth)/layout.tsx`) are unchanged.
- `PageHead` (`src/components/organizer/kit.tsx`): the description is no longer capped at 62ch; it fills the head's width (beside the action when there is one).
- Headings with a count ("Held 7", "Released", "Group chat", and every other heading that puts a count span after the title): the number is vertically centred against the word, no box behind it. Make it one shared piece and use it everywhere.

## Task 2: Home search dropdowns and featured trip card (Sections 1, 2)

**Role:** senior frontend interaction engineer.

- `HomeSearch`: When, Budget per joiner and How many of you look like dropdowns (bordered box, chevron that rotates when open) and open a list directly under the field, built with the shadcn/Radix Select already in the project, with a short open and close transition. Each option shows how many published trips match that option on its own, using the same filter rules `/trips` applies for `month`, `max` and `slots` (put the counting in a pure, tested function that reuses those rules). While data is loading show no counts.
- The form must still submit a GET to `/trips` with only `q`, `month`, `max`, `slots`; an "any" choice submits nothing meaningful (empty or absent, never a literal "any"), and it must still work before JavaScript loads (native select until mounted, without layout shift).
- "Where to" placeholder becomes "Place or pickup point"; the field is wide enough that it is never cut off at any width. Keep the label.
- The two copies of the search on home (signed in and out) keep separate ids. The phone "More filters" behaviour stays.
- Featured trip card (`TripCard feature`): when the card is stretched taller than its content, the picture stub takes all the extra height; the details sit at the bottom with no empty band. When stacked (phones/tablet) the stub keeps a sensible height.
- The "N slots left" stamp on a photo stub gets a solid card-colour backing so it is readable on any picture.

## Task 3: Trip, booking and chat fixes (Sections 4, 5, 6, 7)

**Role:** senior product UI engineer.

- Organizer card (`trip-detail.tsx`): avatar vertically centred with "Organized by" + name; verification chip and rating on their own row under both; chip, rating, bio and link share one left edge; a thin rule above the link and its chevron at the far end.
- Booking detail lower area, 1024px and wider: two equal columns. Left: Payments then History. Right: Travelers then Manage. Under 1024px one column in that same order: Payments, History, Travelers, Manage (DOM order must match visual order). Nothing above that area changes.
- Trip checklist "Add a reminder": the Add button sits on the same row as the input with the same height; hint and error appear below both. Label association and `aria-describedby` stay correct.
- Chat composer (`chat.tsx`, used by every chat): one line high by default, exactly the same height as Send; grows with the text up to about five lines then scrolls (`field-sizing: content` with a fallback for browsers without it); Send stays aligned to the bottom edge. Enter/Ctrl+Enter behaviour unchanged.

## Task 4: Admin Users table and Audit log (Sections 10, 11)

**Role:** senior data-interface engineer.

- Users: shadcn Table restyled to the tokens. Role tabs with counts (All, Travelers, Organizers, Admins), a search over name, email and business name, sort on Name, Bookings and Packages (`aria-sort`), initials tile, Bookings and Packages centred, a "Showing N of M accounts" line, an empty message. Keep the existing suspended chip, brand line and phone card layout.
- An Action column with "View" only for accounts that have something to see (a traveler with bookings, an organizer with packages); admins and empty accounts get none. View opens a read-only dialog (use the existing `Sheet`, bottom sheet on phones): initials, name, role, email, close button; then the list split into "Active bookings" / "Past or expired", or "Active packages" / "Drafts", each row with trip name and a status chip (word plus icon, reusing existing status labels). A package without a name shows "Untitled". No new data access outside `repo.ts`; no edits from this dialog.
- Audit log: shadcn Table (When, Action, By, Booking: trip name with booking id under it, note kept) with all four first lines on one baseline; 10 entries per page; Previous, page numbers and Next always visible (disabled at the ends, no "Show more", nothing to click before pagination appears); with many pages show first, last, current and neighbours with an ellipsis (pure, tested function). Fixed column widths and row heights and the same table height on every page so controls never move. Search returns to page 1. Phones: each entry becomes a card.
- Fix the doubled "by": an event title that already says "by the organizer" must not be followed by "by <name>" (show "Approved by <name>"). Do not change the traveler-facing event titles elsewhere.

## Task 5: Responsive pass, public and traveler

**Role:** senior responsive QA engineer.

Every public and traveler page, tab, sheet and empty state, signed out and signed in (use the demo accounts / QA panel), at 320, 360, 390, 768, 1024, 1280, 1440, 1920 and 2560 wide: `/`, `/trips` (filters sheet), `/trips/[id]`, `/organizers/[id]`, book, pay, cancel, `/bookings` (all tabs), booking detail, group page, `/messages` (list and thread), `/notifications`, `/profile`, `/saved`, `/compare`, `/wallet`, `/help`, auth pages. Look at screenshots, not only measurements. Fix: horizontal scrolling, clipped or overlapping content, anything hidden behind the tab bar or sticky bars, targets under 44px on phones, large unused areas or one-sided columns on wide screens, fields and buttons that do not line up. Do not redesign what is not broken. Write a table of page × width findings (before and after) in the report.

## Task 6: Responsive pass, organizer and admin

**Role:** senior responsive QA engineer.

Same method and widths for every organizer page (overview, requests, receipts, packages, package editor, departures and detail, refunds, disputes, messages, announcements, reviews, business settings) and every admin page (overview, organizers, listings, receipts, refunds, payouts, reports, users, audit), including their sheets and the QA/panel controls. Finish with `npm run build`.
