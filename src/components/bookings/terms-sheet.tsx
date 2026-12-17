"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/**
 * Shown after the booking form checks out and before the booking is made.
 * The traveler reads the Lakbay terms and the organizer's waiver, ticks once, then confirms.
 */
export function BookingTermsSheet({
  open,
  organizer,
  refundSummary,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  organizer: string;
  /** One line on this trip's refund terms, so the traveler sees them before paying. */
  refundSummary: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [agreed, setAgreed] = useState(false);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      dismiss="closerequest"
      fullOnPhone
      title="Before you book"
      description={`Read these, then confirm. ${organizer} runs this trip. Lakbay only connects you and takes the payment.`}
      footer={
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="button" variant="primary" loading={busy} disabled={!agreed} onClick={onConfirm}>
            Confirm booking
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <section aria-labelledby="platform-terms">
          <h3 id="platform-terms" className="text-base font-bold">
            Lakbay terms
          </h3>
          <p className="mt-2 max-h-48 overflow-y-auto rounded-md border border-line bg-surface-2 p-3 text-sm text-ink-2" tabIndex={0}>
            By completing this booking, I agree that Lakbay is a marketplace that connects travelers with independent trip organizers. Lakbay is not responsible for the conduct, acts, or omissions of organizers. I confirm that I and everyone in this booking are 18 years old or older. {refundSummary}
          </p>
        </section>
        <section aria-labelledby="organizer-waiver">
          <h3 id="organizer-waiver" className="text-base font-bold">
            Organizer waiver
          </h3>
          <p className="mt-2 max-h-48 overflow-y-auto rounded-md border border-line bg-surface-2 p-3 text-sm text-ink-2" tabIndex={0}>
            I understand that outdoor and travel activities carry some risk, including injury, accidents, and changes in weather. I join this trip organized by {organizer} of my own choice and accept those risks. I confirm that I am fit to take part. Telling the organizer about any medical condition is optional, but it helps keep me safe.
          </p>
        </section>
        <label className="flex items-start gap-3 text-[0.9375rem]">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-5 shrink-0 accent-harbor" />
          <span>I have read and agree to the Lakbay terms and the organizer waiver above, and everyone in this booking is 18 or older.</span>
        </label>
      </div>
    </Sheet>
  );
}
