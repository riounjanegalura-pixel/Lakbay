"use client";

import { useState } from "react";
import { repo, type BookingView } from "@/lib/db/repo";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/surface";
import { errorText } from "./kit";

function Problem({ text }: { text: string | null }) {
  return text ? (
    <div role="alert">
      <Notice tone="danger" icon="alert" title="Not saved">
        {text}
      </Notice>
    </div>
  ) : null;
}

/** A traveler wants someone else to take a seat: the organizer decides. */
export function SwapReview({ v, organizerId }: { v: BookingView; organizerId: string }) {
  const [error, setError] = useState<string | null>(null);
  const b = v.booking;
  const swap = b.swap;
  if (!swap || b.status !== "confirmed") return null;
  const decide = (approve: boolean) => {
    try {
      repo.decideSwap({ bookingId: b.id, organizerId, approve });
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <div className="mt-3 rounded-md border border-sun/40 bg-sun-wash/50 p-3">
      <p className="text-sm text-ink">
        <strong>Joiner change to review.</strong> {b.travelerNames[swap.index]} to <strong>{swap.name}</strong>.
      </p>
      <Problem text={error} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => decide(true)}>
          <Icon name="check" size={16} />
          Approve change
        </Button>
        <Button variant="quiet" size="sm" onClick={() => decide(false)}>
          Decline
        </Button>
      </div>
    </div>
  );
}
