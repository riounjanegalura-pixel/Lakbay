# Product

<!-- impeccable:product-schema 1 -->

## Platform

web (mobile first)

## Stack

Confirmed by the owner: Next.js (App Router), TypeScript, Tailwind CSS with design tokens as CSS variables, Vitest for the business-rule tests. Also approved by the owner as runtime dependencies: shadcn/ui (copied into `src/components/shadcn`) with Radix (`radix-ui`), lucide-react, class-variance-authority, clsx and tailwind-merge, for the organizer sidebar and its menus; and Material UI (`@mui/material`, `@mui/material-nextjs`, `@mui/x-date-pickers`, Emotion, dayjs) only for the price range slider on /trips and the birth-date picker on the booking request, loaded on the trips routes alone. Motion (`motion`, hooks from `motion/react` only) for the landing page's scroll animation, at the owner's request on 2026-12-07. Any other new runtime dependency still needs the owner's approval first. Data is a typed in-browser store (localStorage) behind one module, so a real database can replace it later.

## Users

- **Traveler / joiner.** Someone in the Philippines, often travelling alone or with one to three companions, who joins an organizer's group trip. Their job: find a trip, compare options, request a seat, pay Lakbay outside the app, and keep track of what is confirmed and what is owed.
- **Travel organizer.** A small operator or guide who runs scheduled group departures. Their job: publish packages, approve requests, manage slots, send announcements, handle refunds and cancellations.
- **System administrator.** Verifies organizers' documents, approves new packages and edits to price, dates, inclusions or refund policy (an organizer's move of a published departure goes live at once; the admin is notified and can review it under Rescheduled departures), checks payment receipts, records payouts, gives the second refund approval, resolves reports and disputes, and can suspend organizers or remove trips.

"Independent traveler" means a person travelling alone who joins a group trip. Private tour booking is out of scope.

## Product Purpose

Trip information is scattered across social media, agencies and booking channels, so joiners struggle to find trips, compare them, talk to organizers and track payments. Lakbay puts group trips in the Philippines in one place: discovery, comparison, booking requests, payment tracking, reviews and ratings, and group coordination.

Success: a joiner can go from search to a confirmed seat without leaving the app to ask "is this still open, what do I pay, and did my receipt go through", and an organizer can see every request and receipt in one queue.

## Positioning

Lakbay holds each payment and releases it to the organizer later, less 10%, and returns it through two approvals when a refund is due. In this prototype all of that is recorded only: no real money moves and there is no payment gateway.

## Constraints

- Peso amounts; dates and times in Asia/Manila.
- Slots can never be oversold. Requests hold slots for 24 hours (organizer reply, then receipt upload).
- No card form, no payment gateway, no "approve in GCash app".
- Light theme only. No dark mode, analytics, social feed or waitlist.
- Travel planning (requested by the client): saved trips and comparison, a trip checklist on accepted bookings, call time, things to bring and an estimated extra budget. Organizers get a passenger list (print and CSV) with check-in, money totals and a minimum-joiner indicator, and approve joiner changes a traveler asks for.
- Later phase, not built: PayMongo payments and Brevo email, which need a server and a real database.
- Sample data is illustrative and must be marked as such. No invented testimonials or visible placeholder text.

## Accessibility

Keyboard-only use must work. Layouts must work at 360px, 768px and 1280px with no clipping or horizontal page scroll. Reduced motion respected.

## Brand commitments

- Theme: "Printed itinerary", like the paper a good organizer hands to joiners. Warm paper, harbor-blue ink, one jeepney-orange accent.
- Fonts: Bricolage Grotesque (headings), Figtree (text), IBM Plex Mono (data).
- Starting colors, OKLCH, to be refined by the design skills: paper .972 .012 85, paper-2 .94 .018 82, card .99 .006 85, ink .24 .025 230, ink-2 .4 .025 230, ink-3 .47 .022 230, line .87 .015 80, line-2 .79 .02 78, harbor .36 .07 228, harbor-ink .3 .06 228, harbor-wash .93 .025 225, sun .55 .15 42, sun-ink .47 .13 40, sun-wash .94 .035 55.
