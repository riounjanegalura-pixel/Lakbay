"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, repo, reviewOf, useDb, type BookingView } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Card, Notice } from "@/components/ui/surface";
import { RatingInput, ReviewQuote } from "@/components/ui/rating";
import { BOOKING_STATUS } from "@/components/ui/chip";
import { shortName } from "@/components/account/session";
import { BookingPageHead, FrameSkeleton, Gate, ownedBooking } from "./booking-frame";

const MAX = 1000;

/** /bookings/[id]/review: completed bookings only, once each. */
export function ReviewView({ id }: { id: string }) {
  const db = useDb();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [posted, setPosted] = useState(false);
  useEffect(() => {
    if (posted) titleRef.current?.focus();
  }, [posted]);

  if (!db) return <FrameSkeleton label="Loading review" />;
  const owned = ownedBooking(db, id);
  if ("blocked" in owned) return owned.blocked;
  const { v } = owned;
  const b = v.booking;
  const existing = reviewOf(db, b.id);
  const user = currentUser(db);
  const brand = v.trip.organizer.brand;

  if (existing) {
    return (
      <>
        <BookingPageHead v={v} title="Thanks for your review" titleRef={titleRef} />
        <div className="mt-6 max-w-2xl space-y-4">
          {posted ? <Notice tone="ok" icon="check" title="Review posted" /> : null}
          <ReviewQuote review={existing} label="Your review" author={user ? shortName(user.name) : undefined} />
          <p className="text-ink-2">
            It shows on {brand}&apos;s organizer page with your first name and last initial. Each booking can be reviewed once, so it can&apos;t be changed.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <ButtonLink href={`/organizers/${v.trip.pkg.organizerId}`} variant="secondary">
              See it on {brand}&apos;s page
            </ButtonLink>
            <ButtonLink href={`/bookings/${b.id}`} variant="quiet">
              Back to the booking
            </ButtonLink>
          </div>
        </div>
      </>
    );
  }

  if (b.status !== "completed") {
    const why =
      b.status === "confirmed"
        ? `You can review ${v.trip.c.name} once the trip ends on ${formatDate(v.trip.c.endDate)}. You'll get a notification.`
        : b.status === "pending" || b.status === "awaiting_payment"
          ? "This booking isn't confirmed yet. Only completed trips can be reviewed, once each."
          : `This booking is ${BOOKING_STATUS[b.status].label.toLowerCase()}, so there is no trip to review. Only completed trips can be reviewed, once each.`;
    return (
      <Gate
        back={`/bookings/${b.id}`}
        backLabel="Booking details"
        icon="star"
        title="Only completed trips can be reviewed"
        action={
          <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
            Back to the booking
          </ButtonLink>
        }
      >
        {why}
      </Gate>
    );
  }

  return (
    <>
      <BookingPageHead v={v} title="Review this trip" titleRef={titleRef} />
      <ReviewForm v={v} travelerId={b.travelerId} onPosted={() => setPosted(true)} />
    </>
  );
}

function ReviewForm({ v, travelerId, onPosted }: { v: BookingView; travelerId: string; onPosted: () => void }) {
  const errId = useId();
  const [rating, setRating] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement | null>(null);
  const brand = v.trip.organizer.brand;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    if (rating === null) return first.current?.focus();
    try {
      repo.submitReview({ bookingId: v.booking.id, travelerId, rating, text });
      onPosted();
    } catch (err) {
      setRuleError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <Card className="mt-6 max-w-2xl">
      <form noValidate onSubmit={submit} className="space-y-6">
        <p className="text-ink-2">
          How was your trip with {brand}? Future joiners read this before they book. You can post one review per booking.
        </p>
        <RatingInput
          name="rating"
          legend="Your rating"
          value={rating}
          onChange={(n) => setRating(n)}
          error={tried && rating === null ? "Choose a rating from 1 to 5." : undefined}
          errorId={errId}
          firstRef={(el) => {
            first.current = el;
          }}
        />
        <Field
          label="What should future joiners know? (optional)"
          hint={`Shown with your first name and last initial. ${text.length} / ${MAX} characters.`}
          error={text.length > MAX ? `Keep it under ${MAX} characters.` : undefined}
        >
          {(ids) => <Textarea {...ids} name="review" rows={5} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        {ruleError ? (
          <div role="alert">
            <Notice tone="danger" icon="alert" title="Not posted">
              {ruleError}
            </Notice>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="max-sm:w-full">
          Post review
        </Button>
      </form>
    </Card>
  );
}
