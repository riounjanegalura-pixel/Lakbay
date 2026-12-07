"use client";

import { useState, type ReactNode } from "react";
import { publishedTrips, useDb, type BookingStatus, type PaymentStatus, type ReceiptDecision, type TripView } from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { BOOKING_STATUS, Chip, PAYMENT_STATUS, RECEIPT_STATUS, StatusChip, type Tone } from "@/components/ui/chip";
import { Countdown } from "@/components/ui/countdown";
import { Input, SelectField, TextField, Field } from "@/components/ui/field";
import { ICON_NAMES, Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Stepper } from "@/components/ui/stepper";
import { Card, EmptyState, Money, Mono, Notice, Skeleton } from "@/components/ui/surface";
import { Tabs } from "@/components/ui/tabs";
import { Timeline } from "@/components/ui/timeline";
import { useNow } from "@/components/ui/use-now";
import { NAV, ROLE_LABEL, splitForTabs } from "@/components/shell/nav";
import { Wordmark } from "@/components/shell/wordmark";
import { TripCard, TripCardSkeleton } from "@/components/trips/trip-card";
import { BookingProgress, JourneyMeter, requestJourney, type Journey } from "@/components/bookings/booking-progress";
import { ReceiptUpload } from "@/components/bookings/receipt-upload";
import { CompareModeButton, CompareTray } from "@/components/compare/compare-picker";
import { CopyButton } from "@/components/ui/copy-button";
import { BlockedButton, MoneyOutsideNote, PACKAGE_STATUS, PackageChips, ReasonDialog, SlotsMeter, VERIFICATION, VerificationChip } from "@/components/organizer/kit";
import { ORG_REFUND, RefundStateChip } from "@/components/organizer/refunds";
import { WaitingChip } from "@/components/bookings/booking-progress";
import { RatingInput, RatingText, ReviewQuote } from "@/components/ui/rating";
import { Composer, MessageList, type ChatMessage } from "@/components/messages/chat";
import { BellButton, NotificationList } from "@/components/notifications/notifications";
import { SignInGate } from "@/components/account/session";
import { AuthCard } from "@/components/account/auth-forms";
import { ChangeRow, priceKeepLine } from "@/components/admin/listings";

const TOKENS: { group: string; items: { name: string; value: string; use: string; dark?: boolean }[] }[] = [
  {
    group: "Paper and ink",
    items: [
      { name: "paper", value: "0.972 0.012 85", use: "Page ground" },
      { name: "paper-2", value: "0.94 0.018 82", use: "Rail, quiet panels" },
      { name: "card", value: "0.99 0.006 85", use: "Card stock" },
      { name: "ink", value: "0.24 0.025 230", use: "Text, headings", dark: true },
      { name: "ink-2", value: "0.40 0.025 230", use: "Secondary text", dark: true },
      { name: "ink-3", value: "0.47 0.022 230", use: "Captions (6.2:1 on paper)", dark: true },
    ],
  },
  {
    group: "Rules",
    items: [
      { name: "line", value: "0.87 0.015 80", use: "Hairlines" },
      { name: "line-2", value: "0.79 0.02 78", use: "Dividers, perforation" },
      { name: "line-3", value: "0.62 0.02 78", use: "Control borders (3.5:1)", dark: true },
    ],
  },
  {
    group: "Harbor blue",
    items: [
      { name: "harbor", value: "0.36 0.07 228", use: "Links, focus, info", dark: true },
      { name: "harbor-ink", value: "0.30 0.06 228", use: "Text on harbor wash", dark: true },
      { name: "harbor-wash", value: "0.93 0.022 225", use: "Ticket stub, info wash" },
    ],
  },
  {
    group: "Jeepney orange: the 10%",
    items: [
      { name: "sun", value: "0.575 0.175 41", use: "The one positive next step; your-turn step (white text 4.7:1)", dark: true },
      { name: "sun-ink", value: "0.48 0.15 40", use: "Pressed, your-turn text (7.0:1)", dark: true },
      { name: "sun-wash", value: "0.945 0.04 55", use: "Your-turn chip ground" },
    ],
  },
  {
    group: "State",
    items: [
      { name: "ok", value: "0.42 0.09 155", use: "Confirmed, verified", dark: true },
      { name: "ok-wash", value: "0.94 0.035 155", use: "" },
      { name: "warn", value: "0.45 0.09 70", use: "Pending, waiting", dark: true },
      { name: "warn-wash", value: "0.95 0.05 85", use: "" },
      { name: "danger", value: "0.47 0.15 27", use: "Rejected, overdue", dark: true },
      { name: "danger-wash", value: "0.95 0.03 25", use: "" },
    ],
  },
];

const JOURNEY_SAMPLES: { label: string; j: Journey }[] = [
  { label: "requesting", j: requestJourney("Tabing Dagat Trips") },
  { label: "pending", j: { current: 1, waitingOn: "organizer", now: "Waiting on Bundok at Bayan to approve your request.", next: "Then you pay Lakbay and upload the receipt." } },
  { label: "your turn to pay", j: { current: 2, waitingOn: "you", now: "Your turn: send ₱3,300 and upload the receipt.", next: "Then Lakbay verifies it and you're confirmed." } },
  { label: "receipt checking", j: { current: 3, waitingOn: "lakbay", now: "Waiting on Lakbay to verify your receipt.", next: "Once it checks out, your booking is confirmed." } },
  { label: "confirmed", j: { current: 5, waitingOn: "none", now: "Confirmed and fully paid. Nothing to do until the trip." } },
  { label: "declined", j: { current: 1, ended: { at: 1, label: "Declined", tone: "danger" }, waitingOn: "none", now: "Tabing Dagat Trips declined this request. Nothing was charged." } },
  { label: "expired", j: { current: 2, ended: { at: 2, label: "Expired", tone: "neutral" }, waitingOn: "none", now: "No receipt arrived within 24 hours, so the slots were released." } },
  { label: "cancelled", j: { current: 1, ended: { at: 1, label: "Cancelled", tone: "neutral" }, waitingOn: "none", now: "This booking was cancelled." } },
];

/** Illustrative receipt thumbnail, drawn inline (no asset). */
const SAMPLE_RECEIPT =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="80"><rect width="64" height="80" fill="#fff"/><rect x="8" y="8" width="48" height="10" fill="#0a5ad1"/><rect x="8" y="26" width="40" height="4" fill="#ccc"/><rect x="8" y="34" width="30" height="4" fill="#ccc"/><rect x="8" y="50" width="48" height="8" fill="#333"/></svg>`,
  );

function Section({ id, title, children, intro }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-6 border-t border-line pt-8">
      <h2 id={id} className="text-2xl font-bold">
        {title}
      </h2>
      {intro ? <p className="mt-1 max-w-[65ch] text-ink-2">{intro}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function StateRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid items-center gap-2 py-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
      <p className="font-mono text-sm text-ink-3">{label}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** Worst case: the longest name, an unbreakable place, a huge price, full, no reviews. */
function worstCaseTrip(): TripView {
  const c = {
    name: "Northern Luzon grand loop: Sagada caves, Banaue and Batad rice terraces, Kalinga tattoo village and Vigan heritage walk with every sunrise stop",
    destination: "Barangay Poblacion Kanlurang Bahagi ng Pinakamahabang Pangalan, Mountain Province",
    startDate: "2027-03-04",
    endDate: "2027-03-17",
    meetingPoint: "Victory Liner Cubao terminal",
    itinerary: [],
    inclusions: [],
    exclusions: [],
    pricePerSeat: 1_250_000,
    totalSlots: 40,
    downPaymentPerSeat: 1_250_000,
    balanceDueDate: "2027-02-20",
    refundPolicy: "",
    photos: [],
  };
  return {
    pkg: { id: "pk_worst", organizerId: "u_x", status: "published", content: c, pendingEdit: null, createdAt: "2026-11-01T00:00:00Z" },
    c,
    organizer: {
      userId: "u_x",
      brand: "Samahan ng mga Lakbay-Bundok at Lakbay-Dagat ng Hilagang Luzon Travel and Tours",
      bio: "",
      verification: "verified",
      idDocName: null,
      permitDocName: null,
      gcashNumber: "",
      bankDetails: "",
    },
    organizerUser: { id: "u_x", name: "X", email: "", phone: "", role: "organizer" },
    slotsLeft: 0,
    isFull: true,
    days: 14,
    pricePerDay: Math.round(1_250_000 / 14),
    rating: null,
    reviewCount: 0,
    hasPendingEdit: false,
    minSlots: null,
    joined: 0,
    minReached: true,
    needed: 0,
  };
}

function rated(t: TripView): TripView {
  return { ...t, rating: 4.7, reviewCount: 37, slotsLeft: 1, isFull: false };
}

export function Styleguide() {
  const db = useDb();
  const now = useNow();
  const [sheet, setSheet] = useState(false);
  const [seats, setSeats] = useState(2);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reasonSaid, setReasonSaid] = useState("");
  const real = db ? publishedTrips(db)[0] : undefined;
  const in5h = now ? new Date(now.getTime() + 5 * 3_600_000 + 12 * 60_000).toISOString() : null;
  const past = now ? new Date(now.getTime() - 3_600_000).toISOString() : null;
  const t0 = now ? now.getTime() : 0;
  const ago = (h: number) => new Date(t0 - h * 3_600_000).toISOString();

  const [rating, setRating] = useState<number | null>(4);
  const [sgMessages, setSgMessages] = useState<ChatMessage[]>([]);
  const sections = ["tokens", "type", "buttons", "fields", "chips", "surfaces", "interactive", "progress", "compare", "receipt", "timeline", "nav", "cards", "organizer", "accounts", "admin", "icons"];

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-[72rem] px-4 pb-24 pt-6 focus:outline-none sm:px-6 md:px-8">
      <header className="mb-8">
        <Wordmark />
        <h1 className="mt-6 text-4xl font-extrabold tracking-[-0.03em]">Styleguide</h1>
        <p className="mt-2 max-w-[60ch] text-ink-2">
          The printed-itinerary system: tokens, type, every primitive in every state, and the data shapes that stress them.
        </p>
        <nav aria-label="Styleguide sections" className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {sections.map((s) => (
              <li key={s}>
                <a href={`#${s}`} className="inline-flex min-h-11 items-center rounded-full border border-line-2 bg-card px-3 text-sm font-medium capitalize no-underline hover:border-harbor">
                  {s}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="space-y-12">
        <Section id="tokens" title="Tokens" intro="OKLCH, defined once in globals.css under @theme. Contrast figures are against paper.">
          <div className="space-y-6">
            {TOKENS.map((g) => (
              <div key={g.group}>
                <h3 className="mb-2 font-semibold">{g.group}</h3>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] gap-3">
                  {g.items.map((t) => (
                    <li key={t.name} className="overflow-hidden rounded-md border border-line bg-card">
                      <div className="h-14 border-b border-line" style={{ background: `var(--color-${t.name})` }} />
                      <div className="px-3 py-2">
                        <p className="font-mono text-sm font-semibold">{t.name}</p>
                        <p className="font-mono text-xs text-ink-3">oklch({t.value})</p>
                        {t.use ? <p className="mt-0.5 text-sm text-ink-2">{t.use}</p> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <p>
                <span className="font-semibold">Radius</span> <Mono>sm 5 / md 8 / lg 12 px</Mono>
              </p>
              <p>
                <span className="font-semibold">Motion</span> <Mono>ease-out .23,1,.32,1 · 140–320 ms</Mono>
              </p>
              <p>
                <span className="font-semibold">Targets</span> <Mono>24 px, 44 px on touch</Mono>
              </p>
            </div>
          </div>
        </Section>

        <Section id="type" title="Type" intro="Bricolage Grotesque for headings and places, Figtree for text, IBM Plex Mono for money, dates and references.">
          <div className="space-y-4">
            <p className="font-display text-5xl font-extrabold leading-none tracking-[-0.03em]">Siargao</p>
            <p className="font-display text-4xl font-bold leading-tight">Heading 4xl · 42</p>
            <p className="font-display text-3xl font-bold">Heading 3xl · 32</p>
            <p className="font-display text-2xl font-bold">Heading 2xl · 26</p>
            <p className="font-display text-xl font-semibold">Heading xl · 21</p>
            <p className="text-lg">Body lg · 18. Trips from local organizers around the Philippines.</p>
            <p className="max-w-[65ch]">
              Body base · 16. Full refund of verified payments if you cancel 14 or more days before departure. 50% from 7 to
              13 days. No refund within 6 days.
            </p>
            <p className="text-sm text-ink-2">Small · 14. Secondary details and hints.</p>
            <p className="text-xs text-ink-3">Caption · 13. The smallest size used.</p>
            <p className="font-mono text-lg tabular">
              <Money amount={9800} /> · <Money amount={1250000} /> · Dec 23–26, 2026 · bk_103
            </p>
          </div>
        </Section>

        <Section
          id="buttons"
          title="Buttons"
          intro="60/30/10: paper and neutrals are the 60, harbor blue (ink, structure, nav, selection) the 30, and orange the 10: only the one positive next step on a screen. Danger is outlined red for cancel and refund, never orange."
        >
          {(["primary", "secondary", "quiet", "danger"] as const).map((v) => (
            <div key={v} className="mb-4">
              <h3 className="mb-1 font-semibold capitalize">{v}</h3>
              <StateRow label="default">
                <Button variant={v}>Request to join</Button>
                <Button variant={v} size="sm">
                  Small
                </Button>
                <Button variant={v}>
                  <Icon name="upload" size={18} />
                  With icon
                </Button>
              </StateRow>
              <StateRow label="hover">
                <Button variant={v} forceState="hover">
                  Request to join
                </Button>
              </StateRow>
              <StateRow label="focus">
                <Button variant={v} forceState="focus">
                  Request to join
                </Button>
              </StateRow>
              <StateRow label="disabled">
                <Button variant={v} disabled>
                  Request to join
                </Button>
              </StateRow>
              <StateRow label="loading">
                <Button variant={v} loading>
                  Uploading
                </Button>
              </StateRow>
            </div>
          ))}
          <StateRow label="link">
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
            <ButtonLink href="/trips" variant="secondary">
              Find another trip
            </ButtonLink>
          </StateRow>
        </Section>

        <Section id="fields" title="Fields" intro="16 px text in every control, so phones never zoom. Borders at 3.5:1.">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Destination" placeholder="Siargao" hint="Default, with a hint" />
            <Field label="Hover">{(ids) => <Input {...ids} defaultValue="Hovered" forceState="hover" />}</Field>
            <Field label="Focus">{(ids) => <Input {...ids} defaultValue="Focused" forceState="focus" />}</Field>
            <TextField label="Disabled" defaultValue="Can't change this" disabled />
            <TextField
              label="Full name of joiner 2"
              defaultValue=""
              error="Enter the second joiner's full name."
              hint="As it appears on a government ID."
            />
            <SelectField label="Departure month" defaultValue="">
              <option value="">Any month</option>
              <option>December 2026</option>
              <option>January 2027</option>
            </SelectField>
          </div>
        </Section>

        <Section id="chips" title="Status chips" intro="Booking and payment are separate facts, so they are always two chips. Each has a word and a shape, never color alone.">
          <h3 className="mb-2 font-semibold">Booking status (7)</h3>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(BOOKING_STATUS) as BookingStatus[]).map((s) => (
              <StatusChip key={s} kind="booking" status={s} />
            ))}
          </div>
          <h3 className="mb-2 mt-5 font-semibold">Payment status (7)</h3>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PAYMENT_STATUS) as PaymentStatus[]).map((s) => (
              <StatusChip key={s} kind="payment" status={s} />
            ))}
          </div>
          <h3 className="mb-2 mt-5 font-semibold">Receipt decision (3)</h3>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(RECEIPT_STATUS) as ReceiptDecision[]).map((s) => (
              <StatusChip key={s} kind="receipt" status={s} />
            ))}
          </div>
          <h3 className="mb-2 mt-5 font-semibold">Tones and trip chips</h3>
          <div className="flex flex-wrap gap-2">
            {(["neutral", "info", "ok", "warn", "danger", "accent"] as Tone[]).map((t) => (
              <Chip key={t} tone={t} icon="info">
                {t}
              </Chip>
            ))}
            <Chip tone="neutral" icon="ban">
              Full
            </Chip>
            <Chip tone="accent" icon="users">
              2 of 12 slots left
            </Chip>
            <Chip tone="danger" icon="alert">
              Overdue
            </Chip>
          </div>
        </Section>

        <Section id="surfaces" title="Surfaces">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="font-semibold">Card</h3>
              <p className="mt-1 text-ink-2">One level of card stock on paper. Cards never nest.</p>
              <p className="mt-3">
                <Money amount={19600} className="text-xl font-semibold" /> <span className="text-sm text-ink-3">for 2 joiners</span>
              </p>
            </Card>
            <div className="space-y-2">
              <Notice tone="info" title="Receipt is being checked">
                Lakbay will verify your payment.
              </Notice>
              <Notice tone="warn" icon="clock" title="Hold ends soon">
                Upload the receipt before the hold ends.
              </Notice>
              <Notice tone="danger" icon="alert" title="Your balance is overdue">
                Pay it and upload the receipt.
              </Notice>
              <Notice tone="ok" icon="check" title="Payment verified" />
            </div>
            <EmptyState
              icon="search"
              title="No trips match"
              action={<Button variant="secondary">Clear search and filters</Button>}
            >
              <p>Try another destination, a wider price range, or any month.</p>
            </EmptyState>
            <div aria-hidden="true" className="space-y-3 rounded-lg border border-line bg-card p-5">
              <p className="font-mono text-sm text-ink-3">skeleton</p>
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-10 w-32" />
            </div>
          </div>
        </Section>

        <Section id="interactive" title="Tabs, sheet, stepper, countdown">
          <div className="grid gap-6 md:grid-cols-2">
            <Card className="min-w-0">
              <Tabs
                label="Bookings"
                items={[
                  { id: "pending", label: "Pending", content: <p className="text-ink-2">Requests waiting on you or the organizer.</p> },
                  { id: "upcoming", label: "Upcoming", content: <p className="text-ink-2">Confirmed trips that have not started.</p> },
                  { id: "past", label: "Past", content: <p className="text-ink-2">Completed trips you can review.</p> },
                  { id: "cancelled", label: "Cancelled", content: <p className="text-ink-2">Cancelled, declined and expired.</p> },
                ]}
              />
              <p className="mt-3 text-sm text-ink-3">Arrow keys, Home and End move between tabs.</p>
            </Card>
            <Card className="space-y-4">
              <div>
                <Button variant="secondary" onClick={() => setSheet(true)} aria-haspopup="dialog">
                  <Icon name="sliders" size={18} />
                  Open a sheet
                </Button>
                <p className="mt-1 text-sm text-ink-3">Bottom sheet on phones, centered from 640 px. Esc, back, or a tap outside closes it.</p>
              </div>
              <Stepper label="Joiners" value={seats} max={4} onChange={setSeats} unit={(k) => (k === 1 ? "joiner" : "joiners")} />
              <div className="space-y-1">
                <p className="text-sm text-ink-3">Countdown, live every 30 s</p>
                {in5h ? <Countdown to={in5h} /> : null}
                {past ? <Countdown to={past} /> : null}
              </div>
            </Card>
          </div>
          <Sheet
            open={sheet}
            onClose={() => setSheet(false)}
            title="Filters"
            description="A sheet with a scrolling body and a fixed footer."
            footer={
              <div className="flex justify-between gap-2">
                <Button variant="quiet" onClick={() => setSheet(false)}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={() => setSheet(false)}>
                  Show 8 trips
                </Button>
              </div>
            }
          >
            <div className="space-y-4">
              <TextField label="From (₱)" inputMode="numeric" />
              <TextField label="Up to (₱)" inputMode="numeric" />
              <SelectField label="Open slots" defaultValue="">
                <option value="">Any, including full trips</option>
                <option>At least 2 open slots</option>
              </SelectField>
            </div>
          </Sheet>
        </Section>

        <Section
          id="progress"
          title="Booking progress"
          intro="The same five steps on every booking screen. The current step has a ring and a You/Them tag; orange only when it is the traveler's turn. Terminal states end the line with an X, and later steps are struck through."
        >
          <div className="grid gap-4 lg:grid-cols-2">
            {JOURNEY_SAMPLES.map((s) => (
              <div key={s.label} className="min-w-0">
                <p className="mb-1.5 font-mono text-sm text-ink-3">{s.label}</p>
                <BookingProgress journey={s.j} headingId={`jp-${s.label.replace(/\W+/g, "-")}`} />
                <p className="mt-2">
                  <JourneyMeter journey={s.j} />
                </p>
              </div>
            ))}
          </div>
        </Section>

        <Section
          id="compare"
          title="Compare"
          intro="A Compare mode button in the toolbar, a checkbox on each card while it is on, a sticky tray from the first pick (Compare is orange from two), and /compare: attribute rows with trips side by side. Under 30rem with three trips, a pair picker keeps two side by side, so a phone never swipes."
        >
          {real ? (
            <div className="space-y-5">
              <StateRow label="mode button">
                <CompareModeButton />
                <span className="text-sm text-ink-3">Turns the card checkboxes and the tray on. Off clears the picks.</span>
              </StateRow>
              <div>
                <p className="mb-1 font-mono text-sm text-ink-3">tray (live: reflects this tab&apos;s picks)</p>
                <CompareTray className="!static !mt-0" />
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="cmp-best">
                  <Icon name="check" size={13} />
                  Lowest
                </span>
                <span className="cmp-best">
                  <Icon name="check" size={13} />
                  Most
                </span>
                <span className="text-sm text-ink-3">Difference markers: a word and an icon, never color alone.</span>
              </div>
              <ButtonLink href="/compare?ids=pk_siargao,pk_elnido,pk_batanes" variant="secondary">
                Open a three-trip comparison
              </ButtonLink>
            </div>
          ) : (
            <Skeleton className="h-32 rounded-lg" />
          )}
        </Section>

        <Section id="receipt" title="Receipt upload" intro="A real file input under a large label. Images are shrunk to about 200 KB JPEG in a canvas; PDFs are kept by name. Replace and Remove after a pick.">
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="mb-1 font-mono text-sm text-ink-3">empty</p>
              <ReceiptUpload value={null} onChange={() => {}} error={null} onError={() => {}} />
            </div>
            <div>
              <p className="mb-1 font-mono text-sm text-ink-3">error</p>
              <ReceiptUpload value={null} onChange={() => {}} error="Choose a photo (JPG, PNG, WEBP) or a PDF of the receipt." onError={() => {}} />
            </div>
            <div>
              <p className="mb-1 font-mono text-sm text-ink-3">image attached</p>
              <ReceiptUpload
                value={{ name: "gcash-receipt.jpg", data: SAMPLE_RECEIPT, kind: "image", size: 186_000 }}
                onChange={() => {}}
                error={null}
                onError={() => {}}
              />
            </div>
            <div>
              <p className="mb-1 font-mono text-sm text-ink-3">PDF attached</p>
              <ReceiptUpload value={{ name: "bank-transfer-confirmation.pdf", data: null, kind: "pdf", size: 412_000 }} onChange={() => {}} error={null} onError={() => {}} />
            </div>
            <div>
              <p className="mb-1 font-mono text-sm text-ink-3">copy button</p>
              <CopyButton value="09170000011" label="Copy GCash number" />
            </div>
          </div>
        </Section>

        <Section id="timeline" title="Timeline" intro="Every event kind a booking can carry, with reasons shown where they exist.">
          {now ? (
            <Card>
              <Timeline
                label="Example booking history"
                items={[
                  { id: "1", title: "Request sent", at: ago(40), by: "You", icon: "ticket", tone: "info" },
                  { id: "2", title: "Approved by the organizer", at: ago(30), by: "Bundok at Bayan", icon: "check", tone: "ok" },
                  { id: "3", title: "Receipt uploaded", at: ago(6), by: "You", icon: "upload", tone: "info" },
                  {
                    id: "4",
                    title: "Receipt rejected",
                    at: ago(4),
                    by: "Bundok at Bayan",
                    icon: "alert",
                    tone: "danger",
                    note: "Reason: The amount on the receipt does not match the down payment.",
                  },
                  { id: "5", title: "Hold expired", at: ago(3), by: "Lakbay", icon: "hourglass", tone: "neutral", note: "No receipt was uploaded within 24 hours of approval, so the slots were released." },
                  { id: "6", title: "Declined by the organizer", at: ago(2), by: "Tabing Dagat Trips", icon: "x", tone: "danger", note: "Reason: The group is reserved for a company outing." },
                  { id: "7", title: "Booking cancelled", at: ago(1), by: "You", icon: "ban", tone: "neutral" },
                  { id: "8", title: "Trip completed", at: ago(0.5), by: "Lakbay", icon: "flag", tone: "info" },
                ]}
              />
            </Card>
          ) : (
            <Skeleton className="h-64 rounded-lg" />
          )}
        </Section>

        <Section id="nav" title="Shell navigation" intro="One shell for three roles. Phones show up to five tabs; a role with more gets four tabs and More.">
          <div className="grid gap-4 md:grid-cols-3">
            {(Object.keys(NAV) as (keyof typeof NAV)[]).map((role) => {
              const { tabs, more } = splitForTabs(NAV[role]);
              return (
                <Card key={role}>
                  <h3 className="font-semibold">{ROLE_LABEL[role]}</h3>
                  <ul className="mt-3 space-y-1.5">
                    {NAV[role].map((item) => (
                      <li key={item.href} className="flex items-center gap-2.5 text-[0.9375rem]">
                        <Icon name={item.icon} size={20} className="text-harbor" />
                        <span className="flex-1">{item.label}</span>
                        <span className="font-mono text-xs text-ink-3">{tabs.includes(item) ? "tab" : more.includes(item) ? "more" : ""}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              );
            })}
          </div>
        </Section>

        <Section id="cards" title="Trip cards" intro="The photo-less ticket. Worst case: the longest name, an unbreakable place, a seven-figure price, full, no reviews.">
          <ul className="trip-grid">
            <li className="flex [&>article]:w-full">
              <TripCard trip={worstCaseTrip()} headingLevel="h3" compareToggle={false} />
            </li>
            {real ? (
              <>
                <li className="flex [&>article]:w-full">
                  <TripCard trip={real} headingLevel="h3" />
                </li>
                <li className="flex [&>article]:w-full">
                  <TripCard trip={rated(real)} headingLevel="h3" />
                </li>
              </>
            ) : (
              <li>
                <TripCardSkeleton />
              </li>
            )}
          </ul>
          <div className="mt-6 flex flex-wrap gap-2">
            <StatusChip kind="booking" status="awaiting_payment" />
            <StatusChip kind="payment" status="receipt_rejected" />
            <Chip tone="neutral" icon="user">
              Maria Concepcion Dela Cruz-Villanueva y Bautista
            </Chip>
          </div>
        </Section>

        <Section
          id="organizer"
          title="Organizer"
          intro="Queues, packages and departures reuse the same chips, cards and sheets. Queue cards: the first card is Next up and holds the screen's one orange button; later cards use outlined Approve and quiet Decline. Every no needs a reason, typed in a sheet that a stray backdrop tap can't close."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="font-semibold">Package status</h3>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(PACKAGE_STATUS) as (keyof typeof PACKAGE_STATUS)[]).map((k) => (
                  <PackageChips key={k} pkg={{ status: k, pendingEdit: null }} />
                ))}
                <PackageChips pkg={{ status: "published", pendingEdit: {} as never }} />
              </div>
              <h3 className="pt-2 font-semibold">Verification</h3>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(VERIFICATION) as (keyof typeof VERIFICATION)[]).map((k) => (
                  <VerificationChip key={k} status={k} />
                ))}
              </div>
              <h3 className="pt-2 font-semibold">Refund, organizer side</h3>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(ORG_REFUND) as (keyof typeof ORG_REFUND)[]).map((k) => (
                  <RefundStateChip key={k} status={k} />
                ))}
              </div>
              <h3 className="pt-2 font-semibold">Who is waiting on whom</h3>
              <div className="flex flex-wrap gap-2">
                <WaitingChip journey={{ current: 1, waitingOn: "you", now: "" }} />
                <WaitingChip journey={{ current: 2, waitingOn: "joiner", now: "" }} />
                <WaitingChip journey={{ current: 1, waitingOn: "organizer", now: "" }} />
                <WaitingChip journey={{ current: 5, waitingOn: "none", now: "" }} />
                <WaitingChip journey={{ current: 1, waitingOn: "none", now: "", ended: { at: 1, label: "Declined", tone: "danger" } }} />
              </div>
            </div>
            <div className="space-y-4">
              <h3 className="font-semibold">Slots meter</h3>
              <Card as="div" className="space-y-4">
                <SlotsMeter taken={0} total={12} />
                <SlotsMeter taken={7} total={12} />
                <SlotsMeter taken={11} total={12} />
                <SlotsMeter taken={10} total={10} />
              </Card>
              <h3 className="font-semibold">Blocked with a reason</h3>
              <BlockedButton reason="Verify your account before submitting. You can keep saving drafts.">Submit for review</BlockedButton>
              <BlockedButton variant="danger" size="sm" reason="Available after the grace period ends. A week before departure Lakbay cancels it by itself.">
                Cancel for overdue balance
              </BlockedButton>
              <h3 className="font-semibold">Reason sheet</h3>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="quiet" onClick={() => setReasonOpen(true)} aria-haspopup="dialog">
                  Decline
                </Button>
                {reasonSaid ? <span className="text-sm text-ink-2">Sent: {reasonSaid}</span> : null}
              </div>
              <MoneyOutsideNote />
            </div>
          </div>
          <ReasonDialog
            open={reasonOpen}
            onClose={() => setReasonOpen(false)}
            title="Decline this request"
            description="Ana Reyes · Siargao island hop"
            label="Reason for declining"
            hint="Required. The joiner sees it on their booking."
            missingMessage="Give the joiner a reason."
            confirmLabel="Decline request"
            onConfirm={(r) => {
              setReasonSaid(r);
              setReasonOpen(false);
            }}
          >
            <p>The 2 held slots go back on sale right away.</p>
          </ReasonDialog>
        </Section>

        <Section
          id="accounts"
          title="Accounts, messages, reviews"
          intro="Phase 5 pieces. Sample content below is illustrative. Rating is a native radio group: number and word per value, arrow keys move, the chosen value gets a thicker border, a check and bold text."
        >
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-4">
              <h3 className="font-semibold">Rating input</h3>
              <RatingInput name="sg-rating" legend="Your rating" value={rating} onChange={setRating} />
              <RatingInput name="sg-rating-err" legend="With an error" value={null} onChange={() => {}} error="Choose a rating from 1 to 5." errorId="sg-rating-err-msg" />
              <h3 className="pt-2 font-semibold">Rating text and review</h3>
              <RatingText rating={3} />
              <ReviewQuote review={{ rating: 5, text: "Clear meeting point, on time every day, and the receipts were checked within the hour.", createdAt: ago(48) }} author="Ana R." trip="Siargao island hop" />
              <h3 className="pt-2 font-semibold">Bell</h3>
              <div className="flex flex-wrap items-center gap-3">
                <BellButton count={0} onClick={() => {}} />
                <BellButton count={3} onClick={() => {}} />
                <BellButton count={14} onClick={() => {}} />
              </div>
              <h3 className="pt-2 font-semibold">Notification list (unread, read)</h3>
              <NotificationList
                userId="sg"
                items={[
                  { id: "sg1", userId: "sg", title: "Request approved", body: "Pay and upload your receipt within 24 hours.", href: "/styleguide#accounts", createdAt: ago(2), read: false },
                  { id: "sg2", userId: "sg", title: "Receipt verified", body: "Your down payment was verified. You're confirmed.", href: "/styleguide#accounts", createdAt: ago(30), read: true },
                ]}
              />
            </div>
            <div className="space-y-4">
              <h3 className="font-semibold">Conversation and composer</h3>
              <MessageList
                messages={[
                  { id: "sm1", authorId: "me", text: "Is the airport pickup included for a 10 AM arrival?", createdAt: ago(5) },
                  { id: "sm2", authorId: "org", text: "Yes. We meet at arrivals from 9:00 AM and wait for the last flight.", createdAt: ago(4) },
                  ...sgMessages,
                ]}
                viewerId="me"
                label="Sample conversation"
                author={(m) => (m.authorId === "org" ? { name: "Island Hop Co.", tag: "Organizer" } : { name: "Ana R." })}
                empty={null}
              />
              <Composer
                sticky={false}
                label="Message to Island Hop Co."
                onSend={(text) => setSgMessages((ms) => [...ms, { id: `sg-${ms.length}`, authorId: "me", text, createdAt: new Date().toISOString() }])}
              />
              <h3 className="pt-2 font-semibold">Signed out</h3>
              <SignInGate as="h2" title="Sign in to see your bookings" icon="ticket" next="/bookings">
                Requests, payments and confirmed trips are kept with your account.
              </SignInGate>
              <h3 className="pt-2 font-semibold">Auth card</h3>
              <AuthCard title="Sign in" lead="See your bookings, payments and messages.">
                <Notice tone="info" icon="info" title="Demo: no password is checked" />
              </AuthCard>
            </div>
          </div>
        </Section>

        <Section
          id="admin"
          title="Organizer messages and admin"
          intro="Phase 5b pieces. Pre-booking questions carry a word chip. An edit waiting for approval reads before over after with words, never strike-through or colour alone. The users table stacks into labelled cards under a 36rem container."
        >
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-4">
              <h3 className="font-semibold">Thread chips</h3>
              <div className="flex flex-wrap gap-1.5">
                <Chip tone="info" icon="user">
                  Hasn&apos;t booked yet
                </Chip>
                <Chip tone="accent" icon="arrow-right">
                  Your turn
                </Chip>
              </div>
              <h3 className="pt-2 font-semibold">Edit: before and after</h3>
              <Notice tone="info" icon="wallet" title={priceKeepLine(2)}>
                Every booking keeps the price and down payment it was made at.
              </Notice>
              <ul className="divide-y divide-line rounded-md border border-line bg-card">
                <ChangeRow ch={{ field: "pricePerSeat", before: 8900, after: 9400 }} />
                <ChangeRow ch={{ field: "inclusions", before: ["3 nights room", "Island hop"], after: ["3 nights room", "Island hop", "Airport transfers"] }} />
              </ul>
            </div>
            <div className="space-y-4">
              <h3 className="font-semibold">Users table (illustrative rows)</h3>
              <div className="utable-wrap" role="region" aria-labelledby="sg-users-cap" tabIndex={0}>
                <table className="utable">
                  <caption id="sg-users-cap" className="sr-only">
                    Sample users
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Role</th>
                      <th scope="col">Verification</th>
                      <th scope="col" className="num">
                        Bookings
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        Sample Traveler<span className="block text-sm font-normal text-ink-2">traveler@example.test</span>
                      </th>
                      <td data-label="Role">
                        <Chip icon="user">Traveler</Chip>
                      </td>
                      <td data-label="Verification">—</td>
                      <td data-label="Bookings" className="num font-mono tabular">
                        3
                      </td>
                    </tr>
                    <tr>
                      <th scope="row">
                        Sample Organizer<span className="block text-sm font-normal text-ink-2">organizer@example.test</span>
                      </th>
                      <td data-label="Role">
                        <Chip icon="package">Organizer</Chip>
                      </td>
                      <td data-label="Verification">
                        <VerificationChip status="pending" />
                      </td>
                      <td data-label="Bookings" className="num font-mono tabular">
                        0
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </Section>

        <Section id="icons" title="Icons" intro="One drawn set on a 24 px grid, 1.75 stroke. Decorative only; text beside them carries the meaning.">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
            {ICON_NAMES.map((n) => (
              <li key={n} className="flex flex-col items-center gap-1.5 rounded-md border border-line bg-card px-2 py-3">
                <Icon name={n} size={24} />
                <span className="font-mono text-xs text-ink-3">{n}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </main>
  );
}
