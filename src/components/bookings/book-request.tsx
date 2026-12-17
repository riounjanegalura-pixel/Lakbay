"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { SignInGate } from "@/components/account/session";
import { BackTo } from "./booking-frame";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  PHONE_ERROR,
  RuleError,
  balanceDueFor,
  gcashNumber,
  closeTrips,
  creditBalance,
  liveBookingOnTrip,
  spendableCredits,
  seatPrice,
  currentUser,
  nowOf,
  repo,
  tripView,
  useDb,
  type PaymentPlan,
  type TripView,
} from "@/lib/db/repo";
import { formatDate, formatDateRange } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Stepper } from "@/components/ui/stepper";
import { SubmitBar } from "@/components/ui/submit-bar";
import { Card, EmptyState, Loading, Money, Notice, Skeleton } from "@/components/ui/surface";
import { hasDownPayment, splitDestination } from "@/components/trips/trip-meta";
import { BookingProgress, requestJourney } from "./booking-progress";
import { BIRTH_DATE_FORMAT, BirthDateField } from "./birth-date-field";
import { BookingTermsSheet } from "./terms-sheet";

function nameError(v: string, i: number): string | null {
  if (v.trim().length >= 2) return null;
  return i === 0 ? "Enter your full name." : `Enter joiner ${i + 1}'s full name.`;
}

/** A copy with one position set, growing the list when the stepper went past its end. */
function setAt<T>(list: T[], i: number, v: T): T[] {
  const next = [...list];
  next[i] = v;
  return next;
}

function contactError(field: "name" | "phone", v: string): string | null {
  if (field === "name") return v.trim().length >= 2 ? null : "Enter your emergency contact's name.";
  return gcashNumber(v) ? null : PHONE_ERROR;
}

/** Same bounds as the data layer: a real YYYY-MM-DD date, from 1900 up to today (Manila). */
function birthError(v: string, i: number, today: string): string | null {
  const who = i === 0 ? "your" : `joiner ${i + 1}'s`;
  if (!v) return `Enter ${who} birth date.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || v < "1900-01-01") return `Enter ${who} birth date as a real date.`;
  if (v > today) return "A birth date can't be in the future.";
  if (i === 0 && v > `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`) return "The person booking must be 18 or older.";
  return null;
}

export function BookRequest({ id }: { id: string }) {
  const db = useDb();
  const params = useSearchParams();
  if (!db) return <BookSkeleton />;

  const trip = tripView(db, id);
  const user = currentUser(db);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(nowOf(db));

  if (!trip || !["published", "cancelled"].includes(trip.pkg.status)) {
    return (
      <Blocked back="/trips" backLabel="All trips" icon="compass" title="Trip not found" action={<ButtonLink href="/trips" variant="primary">Browse trips</ButtonLink>}>
        This trip may have been removed, or the link is wrong.
      </Blocked>
    );
  }
  const back = `/trips/${trip.pkg.id}`;
  if (trip.pkg.status === "cancelled" || trip.c.startDate <= today) {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="ban" title={trip.pkg.status === "cancelled" ? "This departure was cancelled" : "This trip has already left"} action={<ButtonLink href="/trips" variant="primary">Find another trip</ButtonLink>}>
        Booking is closed for {trip.c.name}.
      </Blocked>
    );
  }
  if (trip.organizer.suspended) {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="ban" title="Booking is closed" action={<ButtonLink href="/trips" variant="primary">Find another trip</ButtonLink>}>
        This organizer is not taking bookings right now.
      </Blocked>
    );
  }
  const mine = user && liveBookingOnTrip(db.bookings, user.id, trip.pkg.id);
  if (mine) {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="ticket" title="You already booked this trip" action={<ButtonLink href={`/bookings/${mine.id}`} variant="primary">View your booking</ButtonLink>}>
        One booking per trip on each account. To add people, cancel that booking and book again.
      </Blocked>
    );
  }
  if (trip.isFull) {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="ban" title="This trip is full" action={<ButtonLink href="/trips" variant="primary">Find another trip</ButtonLink>}>
        Every slot on {trip.c.name} is paid for, so it can&apos;t be booked. Slots free up when a payment is rejected or a booking is cancelled, so check back later.
      </Blocked>
    );
  }
  if (!user) {
    return (
      <>
        <BackTo href={back} label="Back to the trip" />
        <SignInGate title="Sign in to book a seat" icon="ticket" next={`/trips/${trip.pkg.id}/book${params.get("seats") ? `?seats=${params.get("seats")}` : ""}`}>
          Your booking and your payments are kept with your account. You come straight back here.
        </SignInGate>
      </>
    );
  }
  if (user.suspended) {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="ban" title="Your account is suspended" action={<ButtonLink href="/bookings" variant="primary">View your bookings</ButtonLink>}>
        You can&apos;t make new bookings. Your current bookings stay. Reason: {user.suspended.reason}
      </Blocked>
    );
  }
  if (user.role !== "traveler") {
    return (
      <Blocked back={back} backLabel="Back to the trip" icon="user" title="Booking is for travelers">
        You are signed in as {user.name}, an {user.role}. Sign out from your profile and sign in as a traveler.
      </Blocked>
    );
  }

  const want = Number.parseInt(params.get("seats") ?? "1", 10);
  return <RequestForm key={trip.pkg.id} trip={trip} userId={user.id} userName={user.name} close={closeTrips(db, user.id, trip.pkg.id)} credit={creditBalance(db, user.id, nowOf(db))} creditEnds={spendableCredits(db, user.id, nowOf(db))[0]?.expiresOn} initialSeats={Number.isFinite(want) ? want : 1} today={today} />;
}

function RequestForm({
  trip,
  userId,
  userName,
  close,
  credit,
  creditEnds,
  initialSeats,
  today,
}: {
  trip: TripView;
  userId: string;
  userName: string;
  close: TripView[];
  credit: number;
  creditEnds?: string;
  initialSeats: number;
  today: string;
}) {
  const router = useRouter();
  const { c } = trip;
  const maxSeats = Math.max(1, trip.slotsLeft);
  const [seats, setSeats] = useState(() => Math.min(Math.max(1, initialSeats), maxSeats));
  // Sparse: an entry appears once the stepper reaches that joiner and they type.
  const [names, setNames] = useState<string[]>(() => [userName]);
  const [touched, setTouched] = useState<boolean[]>([]);
  const [births, setBirths] = useState<string[]>([]);
  const [birthTouched, setBirthTouched] = useState<boolean[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [contact, setContact] = useState({ name: "", phone: "" });
  const [contactTouched, setContactTouched] = useState({ name: false, phone: false });
  const contactInputs = useRef<{ name: HTMLInputElement | null; phone: HTMLInputElement | null }>({ name: null, phone: null });
  const [seenClose, setSeenClose] = useState(false);
  const [useFund, setUseFund] = useState(false);
  const closeRef = useRef<HTMLInputElement>(null);
  const closeError = close.length > 0 && !seenClose;
  const balanceDue = balanceDueFor(c);
  const downOpen = hasDownPayment(c) && balanceDue >= today;
  const [plan, setPlan] = useState<PaymentPlan>(downOpen ? "down_plus_balance" : "full");
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const sending = useRef(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const birthInputs = useRef<(HTMLDivElement | null)[]>([]);
  const alertRef = useRef<HTMLDivElement>(null);
  const [announce, setAnnounce] = useState("");

  // If slots were taken meanwhile, never offer more seats than are left.
  const n = Math.min(seats, maxSeats);
  useEffect(() => {
    if (ruleError) alertRef.current?.focus();
  }, [ruleError]);

  const agePriced = c.childPricePerSeat !== undefined || c.infantPricePerSeat !== undefined;
  const joinerNames = Array.from({ length: n }, (_, i) => names[i] ?? "");
  // Joiners 2 and up are asked their birth date only when it changes the price.
  const asksBirth = (i: number) => i === 0 || agePriced;
  const joinerBirths = Array.from({ length: n }, (_, i) => (asksBirth(i) ? (births[i] ?? "") : ""));
  const errors = joinerNames.map((v, i) => nameError(v, i));
  const shown = (i: number) => (touched[i] || submitted) && errors[i];
  const birthErrors = joinerBirths.map((v, i) => (asksBirth(i) ? birthError(v, i, today) : null));
  const birthShown = (i: number) => (birthTouched[i] || submitted) && birthErrors[i];
  const contactShown = (f: "name" | "phone") => ((contactTouched[f] || submitted) && contactError(f, contact[f])) || undefined;
  // A seat without a birth date yet is shown at the adult price.
  const prices = joinerBirths.map((d) => seatPrice(c, d));
  const total = prices.reduce((sum, p) => sum + p, 0);
  const down = prices.reduce((sum, p) => sum + Math.min(c.downPaymentPerSeat, p), 0);
  const { place, region } = splitDestination(c.destination);
  const refundLine =
    c.refundable === false
      ? "This trip is non-refundable once payment is made."
      : `Refunds follow this trip's policy${c.refundDaysBefore !== undefined ? `: cancel at least ${c.refundDaysBefore} days before departure` : ""}.`;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    setSubmitted(true);
    setRuleError(null);
    // First error in reading order: joiner 1 name, joiner 1 birth date, joiner 2 name, ...
    for (let i = 0; i < n; i++) {
      if (errors[i]) {
        inputs.current[i]?.focus();
        return;
      }
      if (birthErrors[i]) {
        birthInputs.current[i]?.querySelector<HTMLElement>('[role="spinbutton"], input')?.focus();
        return;
      }
    }
    for (const f of ["name", "phone"] as const) {
      if (contactError(f, contact[f])) {
        contactInputs.current[f]?.focus();
        return;
      }
    }
    if (closeError) {
      closeRef.current?.focus();
      return;
    }
    setTermsOpen(true);
  };

  const book = () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const bookingId = repo.requestBooking({
        packageId: trip.pkg.id,
        travelerId: userId,
        travelerNames: joinerNames.map((s) => s.trim()),
        travelerBirthdates: joinerBirths,
        emergencyContact: contact,
        acknowledgedCloseTrips: seenClose,
        useCredit: useFund,
        plan: plan === "down_plus_balance" && !downOpen ? "full" : plan,
        // The prices this form shows: the request is refused (RuleError, shown in the alert above) if they changed meanwhile.
        expectedPricePerSeat: c.pricePerSeat,
        expectedDownPaymentPerSeat: c.downPaymentPerSeat,
        expectedChildPricePerSeat: c.childPricePerSeat ?? null,
        expectedInfantPricePerSeat: c.infantPricePerSeat ?? null,
      });
      router.push(`/bookings/${bookingId}`);
    } catch (err) {
      sending.current = false;
      setBusy(false);
      setTermsOpen(false);
      setRuleError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <>
      <Link href={`/trips/${trip.pkg.id}`} className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
        <Icon name="chevron-left" size={18} />
        Back to the trip
      </Link>
      <header className="mb-4">
        <p className="font-mono text-sm font-semibold uppercase tracking-wide text-harbor tabular">
          {place}
          {region ? `, ${region}` : ""} · {formatDateRange(c.startDate, c.endDate)}
        </p>
        <h1 className="mt-1 text-3xl font-bold leading-tight md:text-4xl">Book this trip</h1>
        <p className="mt-1 text-ink-2">
          {c.name} with {trip.organizer.brand}
        </p>
      </header>

      <BookingProgress journey={requestJourney(trip.organizer.brand)} />

      <form noValidate onSubmit={submit} className="mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Book this trip">
        <div className="space-y-8">
          {ruleError ? (
            <div ref={alertRef} tabIndex={-1} role="alert" className="focus:outline-none">
              <Notice tone="danger" icon="alert" title="Your booking wasn't made">
                {/price changed/i.test(ruleError) ? (
                  <>
                    <p>The price changed while you were booking.</p>
                    <p className="mt-1">
                      It is now <Money amount={c.pricePerSeat} /> per joiner
                      {c.downPaymentPerSeat > 0 ? (
                        <>
                          , with <Money amount={c.downPaymentPerSeat} /> down
                        </>
                      ) : null}
                      . Review it below, then submit again.
                    </p>
                  </>
                ) : (
                  <>
                    <p>{ruleError}</p>
                    {/slot|trip is full/i.test(ruleError) ? (
                      <p className="mt-1">Adjust the seats below, or pick another trip.</p>
                    ) : null}
                  </>
                )}
              </Notice>
            </div>
          ) : null}

          <section aria-labelledby="who" className="space-y-4">
            <div>
              <h2 id="who" className="text-xl font-bold">
                Who&apos;s going
              </h2>
              <p className="mt-0.5 text-sm text-ink-3">{trip.slotsLeft} {trip.slotsLeft === 1 ? "slot" : "slots"} left. Name each joiner as on a government ID.</p>
            </div>
            {agePriced ? <AgePrices c={c} /> : null}
            <Stepper label="Joiners" value={n} max={maxSeats} onChange={setSeats} unit={(k) => (k === 1 ? "joiner" : "joiners")} />
            {/* Side by side by the column's own width: beside the sidebar and summary a wide screen leaves it narrow. */}
            <div className="@container space-y-4">
              {Array.from({ length: n }, (_, i) => (
                <div key={i} className="grid gap-4 @lg:grid-cols-[minmax(0,1fr)_17rem] @lg:items-start">
                <Field
                  label={i === 0 ? "Joiner 1: your full name" : `Joiner ${i + 1}: full name`}
                  error={shown(i) || undefined}
                >
                  {(ids) => (
                    <Input
                      {...ids}
                      ref={(el) => {
                        inputs.current[i] = el;
                      }}
                      name={`joiner-${i + 1}`}
                      placeholder="Juan Dela Cruz"
                      autoComplete={i === 0 ? "name" : "off"}
                      autoCapitalize="words"
                      enterKeyHint={i === n - 1 ? "done" : "next"}
                      required
                      aria-invalid={shown(i) ? true : false}
                      value={names[i] ?? ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setNames((cur) => setAt(cur, i, v));
                      }}
                      onBlur={() => {
                        if (!touched[i]) setTouched((cur) => setAt(cur, i, true));
                        const err = nameError(names[i] ?? "", i);
                        setAnnounce(err ? `Error: ${err}` : "");
                      }}
                    />
                  )}
                </Field>
                {asksBirth(i) ? (
                <Field
                  label={`Joiner ${i + 1}: birth date`}
                  hint={`Month / day / year (${BIRTH_DATE_FORMAT}), e.g. 04/12/1995 for 12 April 1995`}
                  error={birthShown(i) || undefined}
                >
                  {(ids) => (
                    <BirthDateField
                      id={ids.id}
                      labelId={`${ids.id}-label`}
                      describedBy={ids["aria-describedby"]}
                      invalid={Boolean(birthShown(i))}
                      value={births[i] ?? ""}
                      today={today}
                      autoComplete={i === 0 ? "bday" : "off"}
                      firstRef={(el) => {
                        birthInputs.current[i] = el;
                      }}
                      onChange={(v) => setBirths((cur) => setAt(cur, i, v))}
                      onBlur={(v) => {
                        if (!birthTouched[i]) setBirthTouched((cur) => setAt(cur, i, true));
                        const err = birthError(v, i, today);
                        setAnnounce(err ? `Error: ${err}` : "");
                      }}
                    />
                  )}
                </Field>
                ) : null}
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="emergency" className="space-y-4">
            <div>
              <h2 id="emergency" className="text-xl font-bold">
                Emergency contact
              </h2>
              <p className="mt-0.5 text-sm text-ink-3">Someone not on this trip. Only your organizer sees it, on the passenger list.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
              {(["name", "phone"] as const).map((f) => (
                <Field key={f} label={f === "name" ? "Contact name" : "Contact phone"} error={contactShown(f)}>
                  {(ids) => (
                    <Input
                      {...ids}
                      ref={(el) => {
                        contactInputs.current[f] = el;
                      }}
                      name={`emergency-${f}`}
                      placeholder={f === "name" ? "Juan Dela Cruz" : "+63 917 123 4567"}
                      type={f === "phone" ? "tel" : "text"}
                      autoComplete="off"
                      autoCapitalize={f === "name" ? "words" : undefined}
                      maxLength={f === "name" ? 80 : 24}
                      required
                      aria-invalid={contactShown(f) ? true : false}
                      value={contact[f]}
                      onChange={(e) => {
                        const v = e.target.value;
                        setContact((cur) => ({ ...cur, [f]: v }));
                      }}
                      onBlur={() => {
                        setContactTouched((cur) => ({ ...cur, [f]: true }));
                        const err = contactError(f, contact[f]);
                        setAnnounce(err ? `Error: ${err}` : "");
                      }}
                    />
                  )}
                </Field>
              ))}
            </div>
          </section>

          <fieldset className="space-y-3">
            <legend className="text-xl font-bold">How you&apos;ll pay</legend>
            <p className="text-sm text-ink-3">You pay Lakbay within 24 hours of booking, with GCash or a QR code. Your seats are taken once your payment is in.</p>
            {credit > 0 ? (
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-line bg-card p-4">
                <input type="checkbox" className="mt-1 size-[1.125rem] flex-none" checked={useFund} onChange={(e) => setUseFund(e.target.checked)} />
                <span>
                  <span className="block font-semibold">
                    Use my Lakbay credit of <Money amount={credit} />
                  </span>
                  <span className="text-sm text-ink-2">
                    Applied as soon as you book, oldest first, up to the total. What is left stays as credit{creditEnds ? `; the oldest part ends ${formatDate(creditEnds)}` : ""}.
                  </span>
                </span>
              </label>
            ) : null}
            {downOpen ? (
              <PlanOption
                checked={plan === "down_plus_balance"}
                onChange={() => setPlan("down_plus_balance")}
                title="Down payment now, balance later"
                body={
                  <>
                    <Money amount={c.downPaymentPerSeat} /> per joiner
                    {n > 1 ? (
                      <>
                        {" "}
                        (<Money amount={down} /> for {n})
                      </>
                    ) : null}
                    , then <Money amount={total - down} /> by{" "}
                    <span className="tabular">{formatDate(balanceDue, { month: "short", day: "numeric" })}</span>
                    . The down payment is not refundable if the balance is still unpaid a week before departure.
                  </>
                }
              />
            ) : null}
            <PlanOption
              checked={plan === "full" || !downOpen}
              onChange={() => setPlan("full")}
              title="Pay in full"
              body={
                <>
                  <Money amount={c.pricePerSeat} /> per joiner
                  {n > 1 ? (
                    <>
                      {" "}
                      (<Money amount={total} /> for {n})
                    </>
                  ) : null}
                </>
              }
            />
            {hasDownPayment(c) && !downOpen ? (
              <p className="text-sm text-ink-3">The down-payment option closed on {formatDate(balanceDue)}, the balance due date.</p>
            ) : null}
          </fieldset>

          {close.length > 0 ? (
            <section aria-labelledby="close-h" className="space-y-3">
              <Notice tone="warn" icon="alert" title={<span id="close-h">You have another trip close to this one</span>}>
                <ul className="list-disc pl-5">
                  {close.map((t) => (
                    <li key={t.pkg.id}>
                      {t.c.name}, <span className="tabular">{formatDateRange(t.c.startDate, t.c.endDate)}</span>
                    </li>
                  ))}
                </ul>
              </Notice>
              <label className="flex min-h-11 cursor-pointer items-start gap-3">
                <input
                  ref={closeRef}
                  type="checkbox"
                  className="mt-1 size-[1.125rem] flex-none"
                  checked={seenClose}
                  required
                  aria-invalid={submitted && closeError ? true : false}
                  aria-describedby={submitted && closeError ? "close-error" : undefined}
                  onChange={(e) => setSeenClose(e.target.checked)}
                />
                <span>These trips are very close. Lakbay is not responsible if I miss one.</span>
              </label>
              {submitted && closeError ? (
                <p id="close-error" role="alert" className="text-sm font-semibold text-danger">
                  Tick the box to book.
                </p>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* Phone/tablet: `contents`, so the submit bar is a child of the form and can stay
            sticky across its whole height. Desktop: one sticky column, summary over the button. */}
        <div className="max-lg:contents lg:sticky lg:top-6 lg:space-y-4">
        <aside aria-labelledby="summary" className="mt-8 lg:mt-0">
          <Card as="div" className="space-y-4">
            <h2 id="summary" className="text-lg font-bold">
              Summary
            </h2>
            <dl className="space-y-2 text-[0.9375rem]">
              <Row term={agePriced ? `${n} ${n === 1 ? "joiner" : "joiners"}, priced by age` : `${n} × ${new Intl.NumberFormat("en-PH").format(c.pricePerSeat)}`} strong>
                <Money amount={total} />
              </Row>
              {plan === "down_plus_balance" && downOpen ? (
                <>
                  <Row term="First payment (down)">
                    <Money amount={down} />
                  </Row>
                  <Row term={`Balance by ${formatDate(balanceDue, { month: "short", day: "numeric" })}`}>
                    <Money amount={total - down} />
                  </Row>
                </>
              ) : (
                <Row term="First payment (full)">
                  <Money amount={total} />
                </Row>
              )}
              <Row term="Due within 24 hours">
                <Money amount={plan === "down_plus_balance" && downOpen ? down : total} className="font-semibold" />
              </Row>
            </dl>
            <p className="flex gap-2 rounded-md bg-harbor-wash px-3 py-2.5 text-sm text-harbor-ink">
              <Icon name="clock" size={18} className="mt-px" />
              <span>
                <strong>Pay within 24 hours.</strong> Your seats are taken once your payment is in. Until then, someone who pays first can take them.
              </span>
            </p>
            <p className="text-xs text-ink-3">There is no approval to wait for. All joiners are booked together.</p>
          </Card>
        </aside>
        <SubmitBar className="mt-4 lg:mt-0" figureLabel={`Total for ${n}`} figure={<Money amount={total} />} note="Pay within 24 hours">
          <Button type="submit" variant="primary" loading={busy}>
            {busy ? "Booking" : `Book for ${n} ${n === 1 ? "joiner" : "joiners"}`}
          </Button>
        </SubmitBar>
        </div>
        <p role="status" aria-live="polite" className="sr-only">
          {announce}
        </p>
      </form>
      {/* The key gives a fresh tick every time it opens: agreeing to one booking is not agreeing to the next. */}
      <BookingTermsSheet
        key={termsOpen ? "open" : "closed"}
        open={termsOpen}
        organizer={trip.organizer.brand}
        refundSummary={refundLine}
        busy={busy}
        onConfirm={book}
        onClose={() => setTermsOpen(false)}
      />
    </>
  );
}

function AgePrices({ c }: { c: TripView["c"] }) {
  return (
    <p className="text-sm text-ink-2">
      Adults <Money amount={c.pricePerSeat} />
      {c.childPricePerSeat !== undefined ? (
        <>
          , ages 3 to 11 <Money amount={c.childPricePerSeat} />
        </>
      ) : null}
      {c.infantPricePerSeat !== undefined ? (
        <>
          , under 3 <Money amount={c.infantPricePerSeat} />
        </>
      ) : null}
      . Age is counted on the first day of the trip, and everyone takes a seat.
    </p>
  );
}

function PlanOption({ checked, onChange, title, body }: { checked: boolean; onChange: () => void; title: string; body: ReactNode }) {
  return (
    <label
      className={cx(
        "choice flex cursor-pointer gap-3 rounded-lg border bg-card p-4 transition-colors",
        checked ? "border-harbor bg-harbor-wash/50 shadow-paper" : "border-line-2",
      )}
    >
      <input type="radio" name="plan" checked={checked} onChange={onChange} className="mt-1 size-[1.125rem] flex-none" />
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-2">{body}</span>
      </span>
    </label>
  );
}

function Row({ term, children, strong }: { term: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? "font-semibold" : "text-ink-2"}>{term}</dt>
      <dd className={cx("text-right", strong && "text-lg font-semibold")}>{children}</dd>
    </div>
  );
}

function Blocked({
  back,
  backLabel,
  icon,
  title,
  action,
  children,
}: {
  back: string;
  backLabel: string;
  icon: "compass" | "ban" | "user" | "ticket";
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <Link href={back} className="mb-4 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline">
        <Icon name="chevron-left" size={18} />
        {backLabel}
      </Link>
      <EmptyState as="h1" icon={icon} title={title} action={action}>
        <p>{children}</p>
      </EmptyState>
    </>
  );
}

export function BookSkeleton() {
  return (
    <Loading label="Loading booking form">
      <Skeleton className="mb-4 h-6 w-32" />
      <Skeleton className="mb-2 h-5 w-64 max-w-full" />
      <Skeleton className="mb-5 h-10 w-56" />
      <Skeleton className="h-28 rounded-lg" />
      <Skeleton className="mt-6 h-72 rounded-lg" />
    </Loading>
  );
}
