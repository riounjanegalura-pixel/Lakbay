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
  { id: "holds", title: "The 24-hour holds" },
  { id: "cancelling", title: "Cancelling and refunds" },
  { id: "dates", title: "Date changes" },
  { id: "minimum", title: "Minimum joiners" },
  { id: "reminders", title: "Reminders" },
  { id: "reviews", title: "Reviews" },
  { id: "reporting", title: "Reporting a problem" },
  { id: "accounts", title: "Your account in this demo" },
];

/** Same five steps, same words, as the booking progress on every booking screen. */
const STEPS = [
  ["Request", "Choose a trip, say how many are going and name each joiner. Nothing is paid yet."],
  ["Organizer approves", "The organizer accepts or declines. If they decline, you see their reason and nothing is charged."],
  ["Pay", "Scan the QR code on the pay page with GCash, Maya or your bank app. You can also send the money another way and upload the receipt with its reference number."],
  ["Lakbay verifies", "A QR payment is checked by itself. Lakbay checks an uploaded receipt against what it received."],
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
          <p>Every booking goes through the same five steps, and the booking page always shows which one you are on and who it is waiting for.</p>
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
            <strong>Lakbay holds your payment.</strong> You pay it to Lakbay by QR, or by GCash or bank transfer from your own app, and
            Lakbay releases the money to the organizer later. Capstone demo: the price shown is never charged. Payments run in PayMongo test mode, or charge ₱1 at most.
          </p>
          <p>
            If you pay without the QR code, <strong>upload the receipt</strong> (a screenshot, photo or PDF). Lakbay checks it. If it is rejected, you see the
            reason and can upload a corrected one.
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

        <Section id="holds" title="The 24-hour holds">
          <p>
            Sending a request <strong>holds your slots</strong>, so nobody else can take them while you wait. Trips can never be oversold: when every
            slot is taken or held, the trip shows Full and can&apos;t be requested.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>The organizer has 24 hours to answer your request.</li>
            <li>Once approved, you have 24 hours to pay by QR or upload your receipt.</li>
            <li>A submitted receipt stops the clock. A rejected receipt starts a new 24 hours.</li>
          </ul>
          <p>If a hold runs out, the slots are released and the booking shows as expired. Nothing is charged.</p>
        </Section>

        <Section id="cancelling" title="Cancelling and refunds">
          <p>
            <strong>Nothing paid yet?</strong> You can cancel a pending or unpaid request at once from the booking page.
          </p>
          <p>
            <strong>Already paid?</strong> Ask for a refund from the booking page.
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>The organizer approves or rejects it with a reason, following the refund terms you booked under.</li>
            <li>If the organizer changes the trip&apos;s refund policy later, your booking keeps the terms it was made under.</li>
            <li>A refund window counts back from the trip&apos;s start date (after a date change, from the original one).</li>
            <li>After the organizer approves, Lakbay approves it too.</li>
            <li>Lakbay holds your payment until it pays the organizer, so while it still holds the money, Lakbay sends the refund.</li>
            <li>Once the organizer has been paid, the organizer sends it and records the reference number in Lakbay.</li>
          </ul>
          <p>
            <strong>Trip moved because too few joined?</strong> You can take a full refund or a travel fund. A travel fund works only with the same organizer, for one year. After
            that it expires and can&apos;t be used or refunded. You can see your funds under Travel fund in your account menu.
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
              Cancelling then gets you a full refund only if your booking is still within its refund terms, with any day limit counted from the
              original date; a non-refundable package, or a closed refund window, gives no refund; your seats then stay empty and are not sold
              again, and the trip goes ahead.
            </li>
            <li>While the change waits for your answer, payments and the 24-hour hold pause, and no overdue notice is sent.</li>
            <li>
              If you have not answered by the new start date, the hold and the balance pause end: a held request expires and an unpaid balance
              counts as overdue.
            </li>
            <li>Accepting gives you a new balance due date, and a hold that was running starts a fresh 24 hours.</li>
          </ul>
        </Section>

        <Section id="minimum" title="Minimum joiners">
          <p>
            <strong>Minimum joiners.</strong> Some trips go ahead only if enough people join. The trip page shows how many are needed and how many have
            joined. If too few join, the organizer moves the date or cancels the departure. A cancelled departure is fully refunded; after a moved date, a refund follows your booking&apos;s refund terms.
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

        <Section id="accounts" title="Your account in this demo">
          <p>
            Accounts in this version are a front-end demo. <strong>There are no passwords and no email is ever sent.</strong> You sign in with your
            email and a 6-digit code; here a Skip the code button stands in for the email. Everything is saved in this browser only.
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
