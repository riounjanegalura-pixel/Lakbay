# Design

Lakbay's visual world, recorded from the built Phase 2 foundation. Product truth lives in PRODUCT.md; tokens live in `src/app/globals.css` (`@theme`).

## World: the printed itinerary

The paper a good organizer hands to joiners. Each trip is a **ticket**: a harbor-wash stub carrying the destination in large Bricolage Grotesque and the dates in mono, a perforated tear line (dashed rule with two half-circle notches), then the facts a joiner compares. No photos: the place name is the picture. Each booking reads like a **ledger**: two status chips, one next step, a dated history, money in mono.

Mode: Operate. Familiar affordances, one accent, brand carried by the ticket, type and money.

## Color (OKLCH, light theme only)

| Role | Token | Use |
| --- | --- | --- |
| Ground | `paper` .972 .012 85 | Page |
| Panel | `paper-2` .94 .018 82 | Sidebar, quiet surfaces, full-trip stub |
| Card stock | `card` .99 .006 85 | Cards, sheets, controls |
| Ink | `ink` / `ink-2` / `ink-3` | Text; ink-3 is the smallest-text floor (6.2:1 on paper) |
| Rules | `line` / `line-2` / `line-3` | Hairlines / dividers and perforation / control borders (3.54:1 on card, 3.36:1 on paper) |
| Harbor blue | `harbor`, `harbor-ink`, `harbor-wash` | The 30%: links, focus ring (harbor-ink), info, ticket stub, current nav bar, selected tab, unread badge, logo, done steps |
| Jeepney orange | `sun` .575 .175 41, `sun-ink` .48 .15 40, `sun-wash` .945 .04 55 | The 10%: the one positive next step per screen, and the traveler's-turn step in the booking progress. Nothing else. |
| State | `ok`, `warn`, `danger` (+ `-wash`) | Confirmed/verified/best value, pending/few slots, rejected/overdue/destructive |

60/30/10: paper and neutrals ~60, harbor ~30, orange ~10. One orange button per screen (the positive next step); repeated identical CTAs in one row (compare columns) count as one. Cancel and refund use the outlined `danger` button, never orange. State is never color alone: every chip has a word and an icon; the current nav item has a harbor bar plus weight; the selected tab has a harbor underline.

## Booking journey

Every booking screen shows the same five steps (`BookingProgress`): Request → Organizer approves → Pay and upload receipt → Organizer verifies → Confirmed, with a "Your turn / Waiting on organizer / All set / Ended" chip and one sentence on what happens next. Terminal states end the line with an X and strike later steps. The home page's "How booking works" uses the same words.

**No refund possible** (non-refundable, or the window closed): the cancel page shows what was paid, the booking's own policy, and two choices in words. "Keep my booking" (outlined) and "Give up my seat" (outlined danger, only when `seatReleaseRefusal` is null, else a notice says why). Giving up opens a `Sheet` whose first line, on danger-wash, says the paid amount will not come back; then the slots are released. No orange on this screen. Afterwards every label (`gaveUpSeat`) says the seat was given up and the money was paid, never "nothing was paid" or "refund steps".

## Organizer side

Same shell, same chips, same journey words from the other chair: "Your turn" (sun-wash chip) when the organizer must act, "Waiting on joiner" when the traveler must pay, "All set", "Ended" (`organizerJourneyOf`, `WaitingChip`). Phone tabs: see Phase 5b below. Queue counts badge the nav.
- Queues (requests, receipts, refunds) are one column of cards on phones, two from 1280px, most urgent first. The first card is "Next up" (sun border, lift) and holds the screen's one orange button; every other card's main action is outlined secondary, and every "no" (Decline, Reject) is a quiet button that opens a reason sheet whose confirm is the outlined danger button. After an action the result message takes focus, so keyboard users keep their place when the card leaves.
- Reason sheets (`ReasonDialog`) say what will happen above a required field, focus the field on open, validate on blur once edited and on submit, and use `closedby="closerequest"` so a backdrop tap never loses typing.
- Overview: the title with today's date under it (no business-name subtitle). "Waiting on you" shows a tile (count, one baseline, "Your turn" / "Expires soon" / "Overdue") only for a queue above zero, most urgent first; the queues at zero fold into one quiet line ("Refund requests and overdue balances: nothing waiting."), and when nothing waits one line says "You are all caught up. Nothing is waiting on you." Then upcoming departures with a slots meter, and one line for packages in progress ("1 package in admin review, 2 drafts." with an "Open packages" link; a zero part is left out, the line is hidden when both are zero). The orange button goes to the most urgent queue. The admin overview uses the same date line and tile rule.
- Packages cards carry no slots bar (Departures and Overview keep the meter). The Requests empty card is titled "No requests waiting".
- Package editor: sections as cards, the publish checklist (`missingForPublish`) collapsible above the form on phones and a sticky side panel from 1024px; the `SubmitBar` carries the actions on phones and tablets. Published packages show live which changed fields wait for admin and which go live at once. Unverified organizers get a focusable `aria-disabled` Submit with the reason beside it.
- Disputes (`/organizer/disputes`, under More): travelers' booking disputes, open oldest first then resolved; the organizer replies once (warned before sending, read-only after), the first awaiting a reply is "Next up" with the orange Send, and the admin's report card shows "Traveler" and "Organizer" sides.
- Slots meter: words first ("6 of 12 slots taken", "6 left" / "Full"), a 6px bar as shape only.

## Accounts, messages, reviews (Phase 5a)

- **Auth** (`/login`, `/signup`, `/forgot`, route group `(auth)`): a calm single column with no app nav. The card is a ticket whose harbor stub carries the page title; one orange submit. Each screen says plainly that accounts are a front-end demo (no password checked, no email sent). Login lists the seeded accounts under a dashed DEMO box. Autofill per the Chrome guides: `type=email` + `autocomplete=username` + `spellcheck=false`, one full-name field, `type=tel`, `enterkeyhint`. Signed-in visitors get "You're signed in" with Continue and "Sign out and use another account". `?next=` is kept only for same-site paths.
- **Signed out**: `SignInGate` (Sign in orange, Create an account outlined, return path kept) replaces any page that needs an account. The website top bar (see Layout and shell) carries Sign in (outlined) and Sign up (orange, the bar's one orange).
- **Shell**: notifications open a native-dialog sheet with the latest 8, Mark all read and See all: from the phone header's bell (every role), the sidebar's Notifications row (organizer, admin) or the Notifications place (travelers). The sidebar footer's account button opens a menu with Profile (see Layout and shell). `/profile` and `/notifications` live in route group `(account)` with `AppShell role="auto"`, so each role keeps its own nav there. Footer: Help and Sign in when signed out; signed in, see Layout and shell.
- **Unread** is a filled dot, a "New" tag and a heavier title; read items say "(read)" to screen readers.
- **Messages**: phones drill down (list, then the conversation with "All conversations"; the URL carries `?thread=`); from 1024px two panes. Own messages sit right in harbor-wash and say "You"; the organizer carries an "Organizer" tag. The composer is a sticky card above the tab bar with the screen's orange Send; Ctrl/Cmd+Enter sends. Group chat shows other joiners as first name + last initial.
- **Rating**: a native radio group of five choice cards (number + star; the word too from 640px, always in the accessible name), arrows move, chosen = 2px harbor border + check + bold, and "4 of 5: Very good" under the group. Reviews show first name + last initial, words before stars.
- **Report**: always quiet (quiet trigger, outlined submit), never orange. Ask the organizer is outlined, so Request to join stays the trip's one orange action.
- **Sheets close when hidden**: Next keeps the previous route alive but hidden (Activity); `Sheet` closes its dialog on effect cleanup so a modal left open never makes the next page inert.

## Organizer messages, reviews, admin (Phase 5b)

- **Organizer phone tabs**: Overview, Requests, Receipts, Messages; Packages, Departures, Refunds, Announcements, Reviews, Business settings under More. Messages is daily work (a pre-booking answer wins a joiner); packages are edited now and then. The Messages badge counts conversations where the traveler spoke last.
- **Organizer messages** mirror the traveler's (drill-down on phones with `?thread=`, two panes from 1024px). Each thread carries word chips: "Hasn't booked yet" (harbor) and "Your turn" (sun-wash); the open conversation repeats the pre-booking note above the log. The thread list has no orange; the composer's Send is the conversation's one orange.
- **Departure group chat**: a "Group chat" section on `/organizer/departures/[id]`, the same log and composer joiners use; joiners show as first name + last initial. Send turns outlined when the page's orange is "Answer N requests" (`Composer sendVariant`).
- **Reviews**: a summary card (average in mono, "of 5", the word, count) and the spread as rows of number + word + count, with a 6px bar for shape only; then the reviews (`ReviewQuote`).
- **Admin** uses the organizer kit (`PageHead`, `ReasonDialog`, `BlockedButton`, `useFlash`, chips) and the same queue rules: the first actionable card is "Next up" (sun border, lift) and holds the one orange button; other cards' main action is outlined; every "Send back" is quiet and opens a reason sheet with a required note. Resolving a report uses `ReasonDialog confirmVariant="primary"` because the note closes something out rather than saying no.
- **Admin overview**: `QueueTile`s only for queues with something waiting (the empty ones fold into one quiet "nothing waiting" line, see `queue-rules.ts`) and plain totals. The orange goes to open reports first, then organizers, then listings.
- **Listing review**: one listing per row at every width, never side by side, and nothing behind a disclosure: the admin must read it all before approving. A new package shows every field (facts grid, inclusions, exclusions, refund policy; day-by-day beside them from 1024px). An edit shows only the changed fields as "Now (public)" over "After approval" (beside each other from 640px), in words, never strike-through or colour alone, and a price or down-payment change states "N existing bookings keep their original price; only new bookings use the new price." Approve on a new package from an unverified organizer is a `BlockedButton` with a link to Organizers.
- **Rescheduled departures** (`#rescheduled`, below the queue on `/admin/listings`, hidden when none, `rescheduledListings`): read-only, so no buttons and no orange; it says nothing needs approval and describes what travelers were asked at the time of each move. One card per trip (latest move first) with organizer, move count and "See the live trip"; a trip cancelled after its move carries a danger chip "Cancelled after the move" and the link reads "See the trip page" (the public page shows the cancellation); each move is a row with when (mono `<time>`), "Was" then "Moved to" (side by side from 640px, words plus an arrow, never colour alone) and the organizer's reason.
- **Verification**: shows the ID and permit file names in mono and says plainly that the demo keeps names only.
- **Reports**: open first with reporter, a "Listing report" or "Booking dispute" chip, the listing linked to its public page or a booking summary (lead traveler, trip, both status chips) with no link to traveler-only pages; resolved reports keep reason and resolution.
- **Evidence** (`EvidenceBlock`, booking disputes, open and resolved): a native `<details>` collapsed by default, summary with counts ("Evidence: 2 payments, 5 messages"), then payments (receipt thumbnail opens a `Sheet`), the booking history (same event words as the traveler's page, `booking-labels.ts`) and the traveler–organizer direct thread. Read-only, no actions inside; the booking's group chat is never shown. The traveler sees where their report stands on the booking itself ("Your report", `#report`).
- **Users** (`.utable`): one semantic table with a sticky header; under a 36rem container each row becomes a card whose cells name their column (`data-label`), per the Chrome responsive-table guide.

## Landing scene (home hero)

- **Concept: the printed itinerary's map comes alive.** A chart of the Philippines in paper relief (stacked card-stock layers, the Cordillera raised where Sagada and Mt. Pulag sit) on a harbor-wash sea with a 2° graticule, and a dotted route through four places the sample trips go: Sagada, Coron, Bohol, Siargao. One small orange pin is the only accent; the orange "Search trips" button stays the standout. Outlines are stylised from longitude/latitude, not survey data. Labels are IBM Plex Mono in ink.
- **One composition, two renderers.** `landing-map.ts` holds the islands, route, colors and an orthographic projection; the server-rendered SVG poster (`hero-map-poster.tsx`) and the 3D scene (`hero-map-scene.tsx`, three.js + react-three-fiber) both read it. Orthographic is affine, so the poster is the scene's exact first frame and the 400ms crossfade is invisible. Flat `MeshBasicMaterial` colors, no lights, no textures, no post-processing.
- **Motion.** Once, after it appears, the chart turns 5° over 1.4s so the relief shows its depth. After that it moves only with scroll (passive listener): the pin travels the route, travelled dots darken to harbor-ink, the chart turns up to 9° more and tilts 5°. No idle loop, nothing over 5s, nothing flashes. Below the hero, "How booking works" is the progressive sequence: each step's ink rule draws and the step settles in (opacity, 0.75rem) on a native CSS view timeline, inset by the scroll padding so steps finish as they clear the phone tab bar, staggered left to right when side by side. Nothing fades on exit.
- **Fallback rules (poster only, no three.js requested):** `prefers-reduced-motion: reduce` (also mid-visit), no WebGL, `navigator.deviceMemory <= 4`, `hardwareConcurrency <= 4`, `connection.saveData`, effective type 2g/3g, the chunk failing or being blocked, the scene throwing (error boundary) or losing its WebGL context. Reduced motion and unsupported browsers show the steps static and complete.
- **Loading.** `hero-map.tsx` is the only client code on the initial load (about 1 KB gzip). It waits for the load event, then idle, then the frame in view (IntersectionObserver), then `import()`s the scene chunk. Only `/` can request it.
- **Never in the way.** The frame is aria-hidden with nothing focusable; its size is fixed by CSS (4:3, max 20rem tall under 1024px), so nothing shifts. Canvas and labels are `pointer-events: none` with `touch-action: pan-y`; the pointer layer is disabled (`events` returns `enabled: false`), so the scene adds no touch, wheel or pointer listeners and never calls `preventDefault`.
- **Performance budget.** Lazy scene chunk about 0.93 MB raw / 245 KB gzip (three + react-three-fiber), zero bytes on any other route. `frameloop="demand"`: frames only while settling, only while the map is on screen and the tab is visible. DPR capped at 1.5 on phones and coarse pointers, 2 elsewhere. A few dozen small procedural meshes plus one instanced mesh for the route's dots; zero draw calls while idle or off-screen (measured). Geometry and materials are disposed on unmount.

## Compare

`/compare` is a table of attribute rows with one column per trip. Under a 48rem container the attribute becomes a full-width label and the values sit side by side beneath it; under 30rem with three trips a radio pair picker chooses which two are side by side. The column header (place, date) is sticky. Best values carry an "ok" marker with a word.

## Type

- **Bricolage Grotesque**: headings and destination names. Destinations set tight (-0.02 to -0.035em), extrabold.
- **Figtree**: all text and UI labels. Body 16px / 1.55.
- **IBM Plex Mono**: money, dates, booking references, counts only. Always `tabular-nums`.
- Fixed rem scale, ratio about 1.2: 13 / 14 / 16 / 18 / 21 / 26 / 32 / 42 / 56.
- Inputs never below 16px.

## Shape and depth

Radius 5 / 8 / 12px (paper is cut, not pillowed). Two shadows, both offset and ink-tinted: `shadow-paper` (resting card), `shadow-lift` (hover, sticky action, sheets). Cards never nest.

## Layout and shell

One `AppShell` for traveler, organizer and admin; only the nav config changes (`src/components/shell/nav.ts`).
- Under 768px: content plus a fixed bottom tab bar (max five; a role with more gets four plus a "More" sheet). Safe-area padding.
- Under 768px, signed in: a phone header (`md:hidden`) with the wordmark (admins also get a role chip) and a bell; for an organizer it shows the business name (link, "Organizer home") and "Organizer" instead. The More sheet opens with an account block (initials, name, business or role, "Verified organizer" when true; opens Profile), then the extra places and Help, and ends with Sign out. Travelers and admins have five tabs and no More sheet, so the page footer keeps Help, Profile and Sign out below 768px (approved deviation); on 768px+ and for organizers the footer has only the sample-data and no-money lines.
- 768px+: a left sidebar (shadcn `Sidebar`, `collapsible="icon"`), collapsible: icons only (3rem) or icon + label rows (16rem). Default collapsed below 1536px, expanded from 1536px, unless the person chose (see below). There is no header bar on desktop: the sidebar header holds the brand and the collapse trigger, the content holds the places, the footer holds the account button.
- **Sidebar content.** Organizers and admins get a Notifications row first (it opens the notifications sheet; the unread count shows at the row's end, or on the icon when collapsed); travelers have Notifications among their places. Then the role's places in labelled groups ("Daily work", "Trips", "Joiners" for organizers). Collapsed, the group labels go and a short divider line stands between groups (and after the Notifications row); each item keeps its label as tooltip and for screen readers.
- **Account button** (sidebar footer): initials, name, and the business name (organizer) or the role word; "Verified organizer" with a check under it when the organizer is verified. Collapsed it shrinks to the initials, with name and role as tooltip and accessible name. It opens a menu: who you are, Profile, Business settings (organizers only, with the hint "Payment details, documents"), Help, a separator, Sign out in the danger tone. Enter, Space and arrow keys work and Escape returns focus to the button. Profile and Business settings are not among the sidebar's places.
- **Widths.** The shell column (`.page-col`) is 72rem, then 84rem from a 1536px viewport, 92rem from 1920px, 100rem from 2560px (browser zoom-out lands here). Reading and form pages (trip detail, Book, booking pages, messages, notifications, profile, help, organizer editor, settings, announcements, reviews, departure detail) wrap their page in `.page-read` (72rem, centered; the footer follows), so lines and fields never run edge to edge. Lists, grids, queues, compare and admin use the full column.
- **Breakpoints.** 640 (two-column grids inside cards), 768 (tab bar to sidebar), 1024 (side columns: filters, price card, summaries, two-pane messages), 1280 (two-up queues and bookings, five-step row on home), 1536 (sidebar opens by default), 1920 / 2560 (wider column). Zoom is a narrow viewport: 200% on 1280 is the 640 layout, 400% is the 320 layout, and both must hold.
- **Trip grids** (`.trip-grid`): auto-fill columns of at least 17rem: one on phones, two from about 600px of content (so 768 and 1024 beside the filters show two), three at 1440, four at 1920. Home's "Trips with slots left" (`.trip-feature`, container query): three tickets, stacked on phones, the featured one across the top from a 40rem container, then featured left (3fr) with two stacked right (2fr) from 56rem. The featured ticket's stub is only as tall as its words and carries the slots stamp; the body lists up to four inclusions (from 640px) and then price, down payment and cost per day as three facts in a row, so the extra height of the 3fr column holds information, not an empty stub.
- **Home hero** is a container: the headline is 42px on phones, 56px from 640, then `clamp(3.5rem, 1.75rem + 3.2cqi, 4.75rem)` from 1024 (max/min 1.36, so zoom still enlarges it). The map column is 24rem at 1024, 28rem at 1440, 32rem at 1920; under 1024 it is not shown. The search ticket spans the hero: one column of fields on phones, two from a 34rem container, four in a row with an upright tear line from 60rem.
- Discovery filters: bottom sheet under 1024px, sticky 16.5rem sidebar from 1024px (gap 1.5rem, 2rem from 1536, so two cards fit beside it at 1024). Trip detail: price card in a sticky right column from 1024px; below that, a sticky "Request to join" bar above the tab bar.
- Demo controls: an in-flow dark strip at the very top labelled DEMO, opening a sheet. Never floats.
- **No layout shift while loading.** The shell footer is hidden while a page shows a loading region (`#main:has([role=status][aria-busy=true]) > .app-footer`), so it never sits in view and then gets pushed down. Anything that appears after the store loads has its space reserved from the first render: the account button's footer always, and the sidebar Notifications row on `/organizer` and `/admin` pages (their role is fixed). On the account pages (`/profile`, `/notifications`, `role="auto"`) the role, and so whether that row shows, is only known once the store loads, and traveler pages never show it; and skeletons copy the real component's boxes and line heights.
- **Unbroken words break.** `body { overflow-wrap: anywhere }` lets a very long name, email or place wrap instead of forcing sideways scroll. Money, buttons, chips and tabs never break. Text that is cut short (`truncate`, `line-clamp`) carries a `title` or the full text elsewhere.

**Signed out vs signed in.** Nobody signed in: every page in the shell gets a website top bar (`PublicHeader`): wordmark, Trips, How it works (`/#how`), For organizers (`/signup`), Help, then Sign in (outlined) and Sign up (orange). Under 1024px the links fold into a Menu button that opens a native-dialog sheet (Sign in moves into it under 640px). No sidebar, no tab bar, `--tabbar-h` is 0. Signed in: the sidebar (768px+) and bottom tabs; Sign out sits in the account menu (768px+), the More sheet (organizer phone) and the page footer (traveler and admin phone). `html[data-auth]` and `html[data-rail]` are set by an inline script before first paint (`shell-boot.ts`) and kept in step by `AppShell`, so neither face flashes. **Sidebar toggle:** the trigger in the sidebar header, the rail edge and Ctrl/Cmd+B switch icons-only and icon + label; the choice is saved in `localStorage` "lakbay.rail.v1". Collapsed items keep their label for screen readers and as a tooltip, and badges ride on the icon. The current item is a harbor-wash fill, bold harbor-ink label and `aria-current="page"`; parents stay current on child routes. **Landing** (`/`): hero (headline, subline, the search as a ticket: Where to / When / Budget per joiner / How many of you, a dashed tear line, then the page's one orange button; a plain GET to `/trips` using only filters it reads: `q`, `month`, `max`, `slots`), destination chips, "Trips with slots left" (one featured ticket, two beside it, rubber-stamp slots mark), a full-bleed card band "Joining a trip shouldn't take five group chats." (joiners' Filipino comments answered by what the app does), "How booking works" (`#how`), and a full-bleed harbor band for organizers with a light button. The trips come straight after the search so a visitor sees them one scroll down; the questions follow as the reason to trust them. No testimonials until real ones exist. The paper map shows beside the words from 1024px only.
**Home signed in** (`HomeSignedIn`, `.app-only`; the signed-out hero, questions band and organizer band are `.public-only`, so neither face flashes): "Your trips" replaces the hero. The booking the bookings list marks "Next up" (`homeAgenda`, the traveler must pay or re-upload, soonest deadline first) is a ticket with a sun border: place and dates on the stub, Your turn chip and journey meter, then "Send" (the amount) and "Hold ends in" / "Due in" (live countdown) in large mono, and the page's one orange button, the action's own label. Beside it (stacked under 1024px), "Also needs you" (other bookings waiting on the traveler, including date changes and reviews, each row a link with time left) and "Waiting on the organizer" (paper-2). Then "Find another trip": the same search ticket, outlined while a booking holds the orange, orange when nothing needs the traveler. "Trips with slots left" leaves out trips the traveler has an open booking on (`bookedPackageIds`) and says so. "How booking works" stays. On a 360 × 740 phone the orange button sits above the tab bar on the first screen. Organizers and admins signed in get "Trips on Lakbay", a link to their overview and the search.

## Components

`src/components/ui`: Button / ButtonLink (primary, secondary, quiet, danger; sm; loading), CopyButton, Field / Input / Select / TextField / SelectField, Chip and StatusChip (booking 7, payment 7, receipt 3), Card, Money, Mono, Notice, EmptyState, Skeleton + Loading, Sheet (native modal `<dialog>`), Tabs, Stepper, Timeline, Countdown (live, 30s) with `useNow`, Icon (one drawn set, 24px grid, 1.75 stroke). Every state is on `/styleguide`.

## Motion

Small and functional. Press: scale .97 at 140ms. Sheets: slide up 320ms with the drawer curve on phones, fade + scale .97 at 220ms from 640px, using `@starting-style`, `overlay` and `transition-behavior: allow-discrete`. Hover only under `(hover: hover)`. Reduced motion keeps fades and removes movement and the skeleton shimmer.

## Accessibility floor

Skip link first in tab order; focus moves to `#main` after client navigation. One focus ring everywhere (`--focus-ring`): 2px solid outline, 2px offset, so the ring sits on the page and never on the control. Controls also darken their border to harbor-ink. Tabs use a -2px inset ring because the tablist scrolls and would clip it. Radio choice cards (`.choice`) and the receipt picker (`.file-pick`) carry the ring on the whole card. Forced colors switch the ring to `Highlight`.

Contrast, computed from the OKLCH tokens to sRGB (WCAG relative luminance):

| Pair | Ratio | Needs |
| --- | --- | --- |
| Ring `harbor-ink` on `paper` / `card` / `paper-2` | 12.39 / 13.06 / 11.27 | 3:1 |
| Ring `harbor-ink` on `harbor-wash` / `sun-wash` / `danger-wash` | 10.99 / 11.25 / 11.42 | 3:1 |
| Ring on the orange button: `ink` on `sun` (harbor-ink would be 2.85) | 3.47 | 3:1 |
| Ring `ink` on `paper` | 15.11 | 3:1 |
| Old input focus: 22% harbor halo over `card` / `paper` | about 1.25 / 1.18 | 3:1 (failed) |
| Resting input border `line-3` on `card` / `paper` / `paper-2` | 3.54 / 3.36 / 3.06 | 3:1 |

No token changed: the resting borders already pass, and the ring stays harbor-ink/ink, never orange.

Focus is never hidden behind fixed or sticky UI (WCAG 2.4.11). Under 768px, `html` has `scroll-padding-bottom` equal to the tab bar plus the safe area; on Book and Pay it also adds the submit bar's measured height (`--submit-bar-h`).

## Submit bar (Book, Pay)

`SubmitBar` holds the form's one orange action plus the one number it is about (the total, or the amount to send). It is the form's last child and `position: sticky` to the bottom: above the tab bar on phones, 1rem from the bottom on tablets, a plain in-flow row from 1024px, where the summary or ledger already sits beside the form. It looks like trip detail's request bar (a floating card), with `shadow-lift` only while stuck (scroll-state query; browsers without it keep the lift). It stays in DOM order, so it never traps focus or reorders Tab. While a text field has focus on a phone (keyboard up), the tab bar steps aside so the field, the bar and the keyboard fit. Native modal dialogs (browser focus trap and return), light dismiss, no page scroll underneath. Targets 44px on coarse pointers. Sample data note shown once, in the shell footer.
