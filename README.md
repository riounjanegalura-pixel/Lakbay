# Lakbay

A mobile-first web app for finding, comparing, booking and tracking **group trips in the Philippines**.
Travelers request a seat, send payment to Lakbay (GCash or bank transfer), upload a receipt, and track every
step. Lakbay checks receipts, holds the money and releases it to the organizer less 10%. Organizers approve requests,
manage departures and give the first refund approval. An admin checks receipts, payouts and refunds, verifies
organizers and approves listings.

> **This is a front-end prototype.** All data is sample data kept in your browser. **Money is only recorded**: held,
> released and refunded are records, there is no payment gateway and no card form. See "Known limits" below.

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
| Admin | Admin Demo | `admin@example.test` | Checks receipts, releases payouts, approves refunds, verifies organizers, approves listings, resolves reports, suspends organizers and removes trips. |

You can also **sign up** as a new traveler or organizer at `/signup`. A new organizer goes to
Business settings to upload a government ID and a business permit, then waits for the admin to verify them.

## Walk the whole flow

1. As **Ana**, open a trip (for example Mt. Pulag), choose seats, and **Request to join**.
2. Switch to the organizer who owns it (**Liza**): **Booking requests** → **Approve**.
3. Back as Ana: **Pay and upload the receipt**: enter the reference number and attach any image or PDF.
4. As the **admin**: **Receipts** → enter the amount received → **Verify** (or reject with a reason, then Ana
   re-uploads). The booking is now **Confirmed**. A smaller amount keeps it waiting for the rest.
5. Move the demo clock past the full-payment date and the refund window, then as the admin: **Payouts** → **Release**.
6. Move the demo clock past the trip's end date: the booking becomes **Completed**, and Ana can leave **one review**.

Other paths to try: decline a request, let a 24-hour hold expire (demo clock), ask for a refund and approve it as the
organizer and then as the admin, cancel a whole departure, an overdue balance (demo clock past the balance due date
plus 3 days), move a departure that is short of joiners and take a travel fund, edit a published package's price
(waits for admin; existing bookings keep the old price), ask an organizer a question, post in the group chat, report
a listing.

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

**Money**

- Lakbay holds every payment; its cut is 10%. The admin enters what actually arrived. Less than the first required
  amount: the booking is not confirmed and a new 24-hour hold starts. If that hold ends unfinished, what was paid is
  refunded in full.
- A booking's money is released to the organizer once, after the later of the full-payment date and the end of the
  refund window, when it is fully paid (or, after a cancellation, for money that is kept).
- Full payment is due at least 30 days before departure. Booking later than that means paying in full.
- A payment reference number works once: one already waiting for review or verified is refused on any booking.

**Refunds**

- The traveler asks, the organizer approves, Lakbay approves, then the money is sent and recorded with a reference
  number. Nobody can change the amount. A rejection shows the reason of whoever rejected.
- Before release Lakbay sends the money; after release the organizer does. An organizer who does not can be suspended.
- A traveler cancelling inside the refund window gets what was paid less the package's processing fee (10% unless
  set otherwise). A balance never paid: the down payment is **not refundable**. The organizer may cancel after
  the 3-day grace (the seat opens again); if it is still unpaid a week before departure, Lakbay cancels it by itself and
  the seat stays empty. A booking that went through a date change keeps the organizer's manual cancel only.
- The organizer cancels, or the traveler declines new dates: everything paid comes back, whatever the refund terms.
  The organizer's step counts as done. Someone who gave up a seat is also refunded in full if the whole trip is
  cancelled later.
- A trip moved while too few joiners had paid: a traveler who declines picks a full refund or a **travel fund** with
  the same organizer, valid one year. A booking already released offers the refund only.

**Booking**

- The person booking is 18 or older. Optional child (3 to 11) and infant (under 3) prices; everyone takes a seat.
- A second booking on the same trip is marked as the same person. A trip within 3 days of another of yours asks you
  to tick that Lakbay is not responsible if you miss one.
- Requests can't be approved from departure day. Joiner changes close 3 days before.
- Only paid seats count toward the minimum.

**Organizer, admin and notices**

- The admin can suspend an organizer (trips hidden, no requests or approvals; confirmed bookings stay) or remove a
  trip (same effect on bookings as a cancellation). A report the traveler wins can end in a refund (which also
  cancels a booking still on the trip), a warning or a suspension.
- Changing the meeting point or call time notifies booked travelers. A receipt unchecked on departure day reminds
  the admin.
- **Rescheduling.** An organizer can move a published departure any time before its start day. It goes live at once.
  Travelers accept or cancel with a full refund; no answer keeps them on the new dates.

## Saved data and tests

- **Saved-data upgrade.** The data layer is at `DB_VERSION` 4. Data saved by earlier versions is upgraded in
  place and keeps your trips and bookings (walk-in bookings, a removed feature, are dropped) (`src/lib/db/migrate.ts`); only data it cannot read or use is replaced by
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
- **No money handling.** Money is only recorded. The GCash and bank details shown for Lakbay are placeholders.
- **Open rules.** What happens to a travel fund that expires unused is not decided.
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
- **Not built (by design).** Dark mode, analytics, a social feed, saved trips, a waitlist, private tour booking,
  PayMongo, email, staff or driver logins, deducting from future payouts. A real database, login with the three roles, server-side checks and secure file storage are an optional later
  phase
