"use client";

import { useState } from "react";
import { repo, type BookingView } from "@/lib/db/repo";
import { ReceiptFile } from "@/components/bookings/receipt-file";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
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
  const [showId, setShowId] = useState(false);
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
      {swap.idFile ? (
        <>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => setShowId(true)} aria-haspopup="dialog">
            <Icon name="file" size={16} />
            View {swap.name}&apos;s ID
          </Button>
          <Sheet open={showId} onClose={() => setShowId(false)} title={`${swap.name}'s ID`} description="Check the name and birth date against what the traveler sent. The file is deleted when you approve or decline.">
            <ReceiptFile data={swap.idFile.data} name={swap.idFile.name} alt={`ID of ${swap.name}`} />
            <dl className="mt-3 text-sm">
              <dt className="text-ink-3">Birth date given</dt>
              <dd className="font-semibold">{formatDate(swap.birthdate)}</dd>
            </dl>
          </Sheet>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-3">No ID attached.</p>
      )}
      <Problem text={error} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" onClick={() => decide(true)}>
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
