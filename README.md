# Lakbay

A mobile-first web app for finding, comparing, booking and tracking **group trips in the Philippines**.
Travelers request a seat, pay the organizer directly (GCash or bank transfer), upload a receipt, and track
every step. Organizers approve requests, verify receipts, manage departures and refunds. An admin verifies
organizers and approves listings.

> **This is a front-end prototype.** All data is sample data kept in your browser. Lakbay never processes
> money: there is no payment gateway, no card form. See "Known limits" below.

## Run it

Requires Node 22 or newer (developed on Node 24).

```bash
npm install
npm run dev          # http://localhost:3000
```

Other commands:

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm test             # Vitest: business rules (src/lib/db/*.test.ts)
npm run build        # production build
npm run test:e2e     # Playwright browser tests (local only, see below)
npm start            # serve the production build
```

Stack: Next.js 16 (App Router), TypeScript, Tailwind CSS v4, Vitest. The landing page also uses
`three` and `@react-three/fiber` for a lazy-loaded decorative map (it falls back to a static poster for
reduced motion, no WebGL and weak devices).

## Demo accounts

Sign in at `/login` with the email only. **No password is checked and no email is ever sent** (demo sign-in).
You can also switch accounts from the **DEMO** strip at the top of every page (see below). Everything is
illustrative.

| Role | Name | Email | Notes |
| --- | --- | --- | --- |
| Traveler | Ana Reyes | `ana@example.test` | Starts signed in. Has a pending request, an approved booking awaiting payment, a confirmed booking with a balance due, and one with a rejected receipt. |
| Traveler | Ben Lim | `ben@example.test` | Fresh traveler for new requests and questions. |
| Traveler | Cara Dizon | `cara@example.test` | Fills several trips. |
| Organizer | Marco Villanueva (Tabing Dagat Trips) | `marco@example.test` | Verified. Siargao, El Nido, Moalboal (full), Coron, and a package waiting in admin review. |
| Organizer | Liza Mendoza (Bundok at Bayan) | `liza@example.test` | Verified. Batanes, Sagada, Mt. Pulag, Camiguin. |
| Organizer | Rico Aquino (Bagong Biyahe) | `rico@example.test` | **Not verified.** Can draft packages but not publish; upload documents in Business settings. |
| Admin | Admin Demo | `admin@example.test` | Verifies organizers, approves listings, resolves reports. |

You can also **sign up** as a new traveler or organizer at `/signup`. A new organizer goes to
Business settings to upload a government ID and a business permit, then waits for the admin to verify them.

## Walk the whole flow

1. As **Ana**, open a trip (for example Mt. Pulag), choose seats, and **Request to join**.
2. Switch to the organizer who owns it (**Liza**): **Booking requests** → **Approve**.
3. Back as Ana: **Pay and upload the receipt** (any image or PDF).
4. As Liza: **Receipt checks** → **Verify** (or reject with a reason, then Ana re-uploads). The booking is now **Confirmed**.
5. Use the demo clock to move past the trip's end date: the booking becomes **Completed**, and Ana can leave **one review**.

Other paths to try: decline a request, let a 24-hour hold expire (demo clock), cancel with a refund request and
approve/reject/record it, cancel a whole departure, an overdue balance (demo clock past the balance due date plus
3 days), edit a published package's price (waits for admin; existing bookings keep the old price), move a departure's dates (live at once), ask an
organizer a question, post in the group chat, report a listing.

## Demo controls: role switcher, clock and reset

Tap **Demo controls** in the dark strip at the top of any page. It is clearly labelled DEMO.

- **Switch account**: pick any seeded user. (Accounts you sign up for are not listed there; use `/login`.)
- **Demo clock**: **+1 hour**, **+1 day**, **+3 days** move the app's "now" forward, so you can expire holds,
  pass balance due dates, and complete trips without waiting. **Back to real time** resets only the clock.
  The shifted time is shown in Asia/Manila.
- **Reset data**: restores the original sample trips and bookings (asks to confirm). Sample dates are generated
  relative to the first time you open the app, so they are always in the future.

To remove the demo controls entirely: delete `src/components/demo/`, remove its import and `<DemoControls />`
from `src/app/layout.tsx`, and delete the three demo helpers in `src/lib/db/repo.ts`
(`advanceDemoClock`, `resetDemoClock`, `reset`).

## Where things are

```
src/lib/db/           data layer: types, business rules (rules.ts, actions.ts), selectors, seed, store, tests
src/lib/db/repo.ts    the ONE module the UI imports for data (swap it for a real API later)
src/app/              routes: (traveler) public + traveler, (auth), (account), organizer/, admin/, styleguide/
src/components/       ui primitives, shell, and screens by area
PRODUCT.md, DESIGN.md product facts and the design system (tokens, rules, contrast table)
/styleguide           every component and state
```

## Rules worth knowing

- **Rescheduling.** An organizer can move a published departure with **Reschedule** on its departure page at any
  time before its start day; **Move the date** only appears in the not-enough-joiners alert. It goes live at once
  and the admins are notified; no approval is needed. Everyone already booked is asked to accept the new dates or
  cancel with a full refund of what they paid. Until they answer, payments, refund requests and 24-hour holds
  pause, and no overdue notice goes out. For holds and the overdue balance the pause ends on the new start date:
  an unanswered hold can then expire and an unpaid balance can turn overdue. Accepting resets the booking's
  balance due date (never to a past day). New dates can be answered only before the new start day (Manila). If
  nobody answers by then, the change closes as **lapsed** and the booking stays on the new dates; when the booking
  is still active, the traveler and the organizer are both notified. Other edits to a published trip's dates
  (through the package editor) still wait for admin approval, and are refused once the trip has started. Admins
  see every move under **Rescheduled departures** on Listings (read-only).
- **Refund terms.** Whether a trip is refundable, and its refund window, are copied onto each booking when it is
  made; later package edits never change them. The window counts back from the trip's current start date, so a
  reschedule moves it with the trip. With no window set, refund requests stay open until the trip starts.
  Refunds always close at 00:00 (Manila) on the start day: a window of N days stays open until the end of the day
  N days before departure, and a 0-day window, or none, until the day before departure. Screens word it with one
  helper (`formatRefundWindow` in `src/lib/format.ts`).
- **Full refunds when the trip is taken away.** When the organizer cancels a departure, everything verified as paid
  and not yet refunded (verified payments minus refunds already recorded) is approved for refund. The same happens
  when a traveler declines new dates and the booking's terms still give a refund, or a refund is already open. An open refund request, or a
  smaller approved refund, is raised to that amount instead of a second refund being opened, so the total never
  goes above what was paid. If nothing is left to refund, the open refund is rejected.
- **Refund amounts.** An organizer approving a refund can change the amount, but only to a whole number of pesos,
  from 1 up to what is left (verified payments minus refunds already approved or recorded).
- **Overdue balance.** After the 3-day grace, the organizer can cancel a booking whose balance is overdue. If money
  was paid and no refund is open, a refund for the amount not yet refunded opens as **requested**, not approved:
  the organizer still decides it (approve, change the amount, or reject). A refund already open is left as it is.
- **Reports.** A report about a booking can be filed only by its traveler or its organizer, and if it also names a
  trip, the booking must belong to that trip.
- **Giving up a seat.** When a paid booking has no refund (non-refundable, or the window closed), the traveler can
  choose **Give up my seat** on the cancel page. The slots are freed, the organizer is notified, and no refund is
  promised: the money paid stays with the organizer.
- **Minimum joiners.** A package can set an optional minimum. Trip pages show "Needs N to go". Within 14 days of
  departure, if it is not reached, the organizer is notified and can move the date or cancel with full refunds.
- **Reminders.** Travelers are notified 3 days before a balance is due, 7 days before the trip and the day before.
  Each reminder goes out once, inside the app only (no email or SMS).
- **Birth dates.** Every traveler on a request gives a birth date; organizers see them with the names.
- **DOT accreditation.** Organizers may add it next to their ID and business permit. The admin only checks the
  file, so the public page says "DOT accreditation on file", never "accredited".

## Saved data and tests

- **Saved-data upgrade.** The data layer is at `DB_VERSION` 3. Data saved by the previous version is upgraded in
  place and keeps your trips and bookings (`src/lib/db/migrate.ts`); only data it cannot read or use is replaced by
  fresh sample data. Before that happens, the unusable text is copied to the `localStorage` key `lakbay.db.backup`
  (one copy: a later backup replaces it). The data itself stays under `tripmate.db.v1`.
- **End-to-end tests.** `npm run test:e2e` runs Playwright against the app in a real browser. It is local only:
  it never runs in CI or in `npm test`. CI (`.github/workflows/ci.yml`) runs typecheck, lint, test and build.

## Known limits

- **Browser-only data.** Everything is stored in `localStorage` for this browser. Clearing site data or using
  another browser starts fresh. Two tabs stay in sync. There is no server, database or real login.
- **Demo accounts.** No passwords, no emails sent (not even "forgot password"). Anyone can sign in as anyone.
  Permissions are enforced by the data layer for the demo, not by a server.
- **No real files.** Receipt images are shrunk and kept as small data URLs; PDFs, and the organizer's ID and
  permit documents, keep only the file name. There is no package photo upload yet, so trips use a typographic
  "ticket" visual.
- **No money handling.** Payments happen outside the app. Lakbay records the receipt and the organizer
  confirms it.
- **Sample data is made up.** Trips, organizers, people and prices are illustrative. There are no reviews until
  someone completes a trip and posts one.
- **Time zone.** Dates and times are shown in Asia/Manila.
- **Landing page scene.** The 3D map loads lazily (about 246 KB gzip) and only on `/`. Frame rate on real phones
  has not been measured. R3F 9.8.2 with three 0.187 logs a harmless `THREE.Clock` deprecation warning in the
  console when the scene loads.
- **Disputes are lightweight.** When a traveler reports a problem with a booking, the organizer is notified and can
  reply once (Organizer > More > Disputes) before an admin resolves it. The admin sees both sides, and can resolve
  without a reply. Both people are notified of the outcome. There is no back-and-forth, no evidence uploads and no
  appeal; an organizer's own reports about a booking notify the traveler only of the outcome.
- **Not built (by design).** Dark mode, analytics, a social feed, saved trips, a waitlist, private tour booking.
  A real database, login with the three roles, server-side checks and secure file storage are an optional later
  phase.
