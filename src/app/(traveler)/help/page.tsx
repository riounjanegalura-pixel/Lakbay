import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { FocusToc } from "@/components/help/focus-toc";
import { Icon } from "@/components/ui/icon";

export const metadata: Metadata = { title: "Help" };

const SECTIONS = [
  { id: "booking", title: "How booking works" },
  { id: "paying", title: "Paying" },
  { id: "holds", title: "Seats and the 24 hours to pay" },
  { id: "cancelling", title: "Cancelling and refunds" },
  { id: "dates", title: "Date changes" },
  { id: "minimum", title: "Minimum joiners" },
  { id: "reminders", title: "Reminders" },
  { id: "reviews", title: "Reviews" },
  { id: "reporting", title: "Reporting a problem" },
  { id: "accounts", title: "Your account" },
];

/** Same four steps, same words, as the booking progress on every booking screen. */
const STEPS = [
  ["Book", "Choose a trip, say how many are going and name each joiner. There is no approval to wait for, and nothing is paid yet."],
  ["Pay", "On the pay page, show the GCash QR code and scan it with GCash. PayMongo confirms the payment, so no one has to approve it."],
  ["Payment confirmed", "PayMongo confirms your payment and your booking updates by itself. Nobody has to approve it."],
  ["Confirmed", "Your seat is yours. If you chose a down payment, the balance is due by the date on the trip."],
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-6 border-t border-line pt-6">
      <h2 id={id} className="text-2xl font-bold">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-ink-2 [&_strong]:text-ink">{children}</div>
    </section>
  );
}

function TocLinks({ className }: { className?: string }) {
  return (
    <ul className={className}>
      {SECTIONS.map((s) => (
        <li key={s.id}>
          <a href={`#${s.id}`} className="inline-flex min-h-11 items-center font-semibold text-harbor lg:min-h-9">
            {s.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function HelpPage() {
  return (
    <div className="page-read lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-12">
      <header className="lg:col-span-2">
        <h1 className="text-3xl font-bold md:text-4xl">Help</h1>
        <p className="mt-1 max-w-[60ch] text-ink-2">How booking, paying and refunds work on Lakbay, in plain words.</p>
      </header>

      <nav aria-label="On this page" className="mt-6 lg:sticky lg:top-6 lg:self-start">
        <details className="group lg:hidden">
          <summary className="btn btn-secondary btn-sm w-full cursor-pointer list-none justify-between [&::-webkit-details-marker]:hidden">
            On this page
            <Icon name="chevron-down" size={18} className="transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <TocLinks className="mt-1 grid" />
        </details>
        <div className="hidden lg:block">
          <h2 className="text-sm font-semibold text-ink-3">On this page</h2>
          <FocusToc sections={SECTIONS} />
        </div>
      </nav>

      <div className="mt-6 max-w-[68ch] space-y-10">
        <Section id="booking" title="How booking works">
          <p>Every booking goes through the same four steps, and the booking page always shows which one you are on and who it is waiting for.</p>
          <ol className="space-y-3">
            {STEPS.map(([t, body], i) => (
              <li key={t} className="flex gap-3">
                <span className="mt-0.5 font-mono text-sm font-semibold text-harbor tabular">{i + 1}</span>
                <span>
                  <strong className="font-semibold">{t}.</strong> {body}
                </span>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="paying" title="Paying">
          <p>
            <strong>Lakbay holds your payment.</strong> You pay it to Lakbay with a GCash QR code, and Lakbay releases the money to the organizer later.
          </p>
          <p>
            PayMongo confirms each payment, so your booking is confirmed by itself. There is no receipt to upload and no approval to wait for.
          </p>
          <p>
            Some trips let you pay a <strong>down payment</strong> first and the balance later.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Your booking is confirmed once the first payment is verified.</li>
            <li>The balance is due by the date on the trip.</li>
            <li>If it is late, the booking is marked overdue and you are both notified.</li>
            <li>After a 3-day grace period the organizer may cancel it with a reason.</li>
            <li>If it is still unpaid a week before departure, Lakbay cancels it by itself.</li>
            <li>The down payment is not refunded, and when Lakbay cancels it the seat stays empty.</li>
          </ul>
        </Section>

        <Section id="holds" title="Seats and the 24 hours to pay">
          <p>
            A booking <strong>takes its slots once your payment is in</strong>: a confirmed payment or Lakbay credit. Until then it holds nothing, and someone who pays first can take the last slots. Trips can never be oversold: when every slot is
            taken, the trip shows Full and can&apos;t be booked or paid for. A QR payment that arrives after the trip filled is refunded in full.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Once you book, you have 24 hours to pay with a GCash QR code.</li>
            <li>A QR payment that PayMongo is still checking keeps your slots until it is confirmed.</li>
          </ul>
          <p>If the 24 hours run out, the booking shows as expired. Nothing is charged.</p>
        </Section>

        <Section id="cancelling" title="Cancelling and refunds">
          <p>
            <strong>Nothing paid yet?</strong> You can cancel an unpaid booking at once from the booking page.
          </p>
          <p>
            <strong>Already paid?</strong> Cancel inside the refund window and you get what you paid minus the processing fee, as a cash refund to your GCash or as Lakbay credit at once, your choice. Credit is usable on any trip for 365 days. Money paid with Lakbay credit goes back as credit.
          </p>
          <p>
            <strong>Can&apos;t make your date?</strong> Use <strong>Move to another date</strong> on a paid booking to switch to another departure of the same trip. What you paid goes with you. The first move has
            no fee, and a second move carries the processing fee. It is open until the same day the refund window closes.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>No one has to approve it. The refund terms you booked under decide what you get.</li>
            <li>If the organizer changes the trip&apos;s refund policy later, your booking keeps the terms it was made under.</li>
            <li>A refund window counts back from the trip&apos;s start date (after a date change, from the original one).</li>
            <li>Lakbay holds your payment until it pays the organizer, so while it still holds the money, Lakbay sends the refund.</li>
            <li>Once the organizer has been paid, the organizer sends it and records the reference number in Lakbay.</li>
          </ul>
          <p>
            <strong>Trip moved because too few joined, or because of a calamity?</strong> You can take everything back as cash or as Lakbay credit, with no fee. Credit works with any organizer for 365 days. After
            that it expires and can&apos;t be used or refunded. You can see it under Lakbay credit in your account menu.
          </p>
          <p>
            <strong>Paid, but no refund is possible?</strong> If your booking is non-refundable or its refund window has closed, you can still use{" "}
            <strong>Give up my seat</strong> on the booking page before the trip starts. The booking is cancelled and nothing is paid back. Your
            seats stay empty: they are not sold to anyone else.
          </p>
          <p>
            <strong>Someone else going instead?</strong> On a confirmed booking you can ask to change a joiner before the trip starts. The
            organizer approves it, and your price and payments stay the same.
          </p>
          <p>
            If an organizer cancels a departure, every joiner is notified with the reason, and paid bookings get a refund record. If you disagree
            with an organizer&apos;s decision, report the booking and an admin will look at it.
          </p>
        </Section>

        <Section id="dates" title="Date changes">
          <p>
            <strong>If the dates change.</strong> An organizer can move a trip before it starts.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>The new dates take effect at once and the admins are notified.</li>
            <li>You are then asked on your booking page to accept the new dates or cancel.</li>
            <li>
              Cancelling then gets you back everything you paid, even on a non-refundable package or after the refund window has closed.
            </li>
            <li>While the change waits for your answer, payments and the 24-hour hold pause, and no overdue notice is sent.</li>
            <li>
              If you have not answered by the new start date, the pauses end: an unpaid booking expires and an unpaid balance
              counts as overdue.
            </li>
            <li>Accepting gives you a new balance due date, and a hold that was running starts a fresh 24 hours.</li>
          </ul>
        </Section>

        <Section id="minimum" title="Minimum joiners">
          <p>
            <strong>Minimum joiners.</strong> Some trips go ahead only if enough people join. The trip page shows how many are needed and how many have
            joined. If too few join, the organizer moves the date or cancels the departure. A cancelled departure is fully refunded; after a moved date, you can accept the new dates or cancel for everything back as cash or Lakbay credit.
          </p>
        </Section>

        <Section id="reminders" title="Reminders">
          <p>
            <strong>Reminders.</strong> You get a notification three days before a balance is due, a week before the trip and the day before it leaves.
          </p>
        </Section>

        <Section id="reviews" title="Reviews">
          <p>
            You can review a trip once it is <strong>completed</strong>, which is the day after it ends. Each booking can be reviewed{" "}
            <strong>once</strong>, with a rating from 1 to 5 and optional words. Reviews show on the organizer&apos;s page with your first name and
            last initial.
          </p>
        </Section>

        <Section id="reporting" title="Reporting a problem">
          <p>
            On a trip page, use <strong>Report this listing</strong> for wrong details or anything unsafe. On a booking page, use{" "}
            <strong>Report a problem with this booking</strong> for a dispute with the organizer. An admin reviews every report and you are notified of
            the outcome.
          </p>
          <p>
            Before resolving a dispute, an admin can read the payments on the booking and the messages between you and the organizer. They can only
            read them, not change them.
          </p>
        </Section>

        <Section id="accounts" title="Your account">
          <p>
            You sign in with your email and a password. When you sign up, or if you cannot sign in, we also email you a 6-digit code to confirm the
            address. Lakbay also emails you about approvals, payments, cancellations and refunds.
          </p>
          <p>
            <strong>Staying signed in.</strong> An account is signed in on one browser at a time: signing in on another device signs the first one out. Tick <strong>Keep me signed in on this device</strong> to stay
            signed in there. Without it you are signed out after 12 hours away.
          </p>
          <p className="flex flex-wrap gap-x-4">
            <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-harbor">
              Sign in
            </Link>
            <Link href="/signup" className="inline-flex min-h-11 items-center font-semibold text-harbor">
              Create an account
            </Link>
          </p>
        </Section>

        <div className="border-t border-line pt-6">
          <ButtonLink href="/trips" variant="secondary">
            Browse trips
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
