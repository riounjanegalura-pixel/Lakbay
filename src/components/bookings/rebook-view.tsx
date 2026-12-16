"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, nowOf, rebookCarry, rebookQuote, rebookRefusal, rebookTargets, rebookWindow, repo, slotsLeft, useDb, type BookingView, type DbState } from "@/lib/db/repo";
import { formatDate, formatDateRange } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";
import { BookingPageHead, FrameSkeleton, Gate, LedgerCard, ownedBooking } from "./booking-frame";

/**
 * Move a paid booking to another departure of the same trip. What was paid goes with it as Lakbay credit that pays the
 * new booking at once; the first move has no fee, a later one carries the processing fee.
 */
export function RebookView({ id }: { id: string }) {
  const db = useDb();
  if (!db) return <FrameSkeleton label="Loading booking" />;
  const r = ownedBooking(db, id);
  if ("blocked" in r) return r.blocked;
  const { v } = r;
  const user = currentUser(db);
  const back = `/bookings/${v.booking.id}`;
  const refusal = user ? rebookRefusal(db, { bookingId: v.booking.id, travelerId: user.id }, nowOf(db)) : "Sign in again to continue.";
  if (refusal)
    return (
      <Gate back={back} backLabel="Booking details" icon="calendar" title="This booking can't be moved now" action={<ButtonLink href={back} variant="primary">Booking details</ButtonLink>}>
        {refusal}
      </Gate>
    );
  return <RebookForm db={db} v={v} userId={user!.id} />;
}

function RebookForm({ db, v, userId }: { db: DbState; v: BookingView; userId: string }) {
  const router = useRouter();
  const b = v.booking;
  const now = nowOf(db);
  const targets = rebookTargets(db, b.id, now);
  const { held, percent, carry } = rebookCarry(db, b.id);
  const [pick, setPick] = useState(targets[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const window = rebookWindow(b, v.trip.c, now);
  const quote = pick ? rebookQuote(db, b.id, pick, now) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || !pick) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const nextId = repo.rebookBooking({ bookingId: b.id, travelerId: userId, toPackageId: pick });
      router.push(quote && quote.toPay > 0 ? `/bookings/${nextId}/pay` : `/bookings/${nextId}`);
    } catch (err) {
      sending.current = false;
      setBusy(false);
      setError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <>
      <BookingPageHead v={v} title="Move to another date" progress={false} />
      <form noValidate onSubmit={submit} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem] lg:items-start lg:gap-10" aria-label="Move to another date">
        <div className="space-y-5">
          <section aria-labelledby="rb-pick" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
            <h2 id="rb-pick" className="text-xl font-bold">
              Pick the new date
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              The same trip with {v.trip.organizer.brand}. All {b.seats} {b.seats === 1 ? "joiner goes" : "joiners go"} together, with the same names.
            </p>
            <div className="mt-3 space-y-2">
              {targets.map((p) => {
                const checked = p.id === pick;
                const left = slotsLeft(p, db.bookings, db.payments);
                return (
                  <label
                    key={p.id}
                    className={cx("choice flex cursor-pointer gap-3 rounded-lg border bg-card p-4 transition-colors", checked ? "border-harbor bg-harbor-wash/50 shadow-paper" : "border-line-2")}
                  >
                    <input type="radio" name="departure" checked={checked} onChange={() => setPick(p.id)} className="mt-1 size-[1.125rem] flex-none" />
                    <span className="min-w-0">
                      <span className="block font-semibold">{formatDateRange(p.content.startDate, p.content.endDate)}</span>
                      <span className="mt-0.5 block text-sm text-ink-2">
                        <Money amount={p.content.pricePerSeat} /> per joiner · {left} {left === 1 ? "slot" : "slots"} left
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {quote ? (
            <section aria-labelledby="rb-money" className="rounded-lg border border-line bg-card p-4 shadow-paper sm:p-5">
              <h2 id="rb-money" className="text-xl font-bold">
                What happens to your money
              </h2>
              <dl className="mt-3 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                <dt className="text-ink-3">Paid and verified</dt>
                <dd className="text-right font-semibold">
                  <Money amount={held} />
                </dd>
                <dt className="text-ink-3">Processing fee ({percent}%)</dt>
                <dd className="text-right font-semibold">
                  <Money amount={held - carry} />
                </dd>
                <dt className="text-ink-3">Moves with you</dt>
                <dd className="text-right font-semibold">
                  <Money amount={carry} />
                </dd>
                <dt className="text-ink-3">New total</dt>
                <dd className="text-right font-semibold">
                  <Money amount={quote.total} />
                </dd>
                <dt className="border-t border-line pt-1 font-semibold text-ink">{quote.toPay > 0 ? "Left to pay" : quote.creditLeft > 0 ? "Left as Lakbay credit" : "Left to pay"}</dt>
                <dd className="border-t border-line pt-1 text-right font-semibold">
                  <Money amount={quote.toPay > 0 ? quote.toPay : quote.creditLeft} />
                </dd>
              </dl>
              <p className="mt-3 text-sm text-ink-2">
                {percent === 0
                  ? "Your first move has no fee. If you move this new booking again, the processing fee applies."
                  : "You already moved once, so the processing fee applies to this move."}{" "}
                {quote.toPay > 0
                  ? `Pay the ₱${quote.toPay.toLocaleString("en-PH")} within 24 hours with GCash. If you don't, you go back to your first date when it still has room, and otherwise your money stays with you as Lakbay credit.`
                  : quote.creditLeft > 0
                    ? "The new date costs less, so the difference is added to your Lakbay credit."
                    : "The new booking is confirmed at once."}{" "}
                Your old {b.seats === 1 ? "seat opens" : "seats open"} for others.{window.kind === "eligible" && window.deadline ? ` You can move until ${formatDate(window.deadline)}.` : ""}
              </p>
            </section>
          ) : null}

          {error ? (
            <div role="alert">
              <Notice tone="danger" icon="alert" title="Not moved">
                {error}
              </Notice>
            </div>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
              Keep my booking
            </ButtonLink>
            <Button type="submit" variant="primary" loading={busy} disabled={!pick}>
              <Icon name="calendar" size={18} />
              {busy ? "Moving" : "Move my booking"}
            </Button>
          </div>
        </div>
        <LedgerCard v={v} />
      </form>
    </>
  );
}
