"use client";

import { useState, type FormEvent } from "react";
import { PHONE_ERROR, RuleError, currentUser, gcashNumber, refundSender, repo, useDb, type Booking, type Refund, REFUND_DAYS, refundDueBy } from "@/lib/db/repo";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";
import { ConfirmNumberDialog } from "./confirm-number-dialog";

/**
 * Money owed back (spec 9): the traveler takes it as Lakbay credit with no fee while Lakbay still holds it,
 * or gives the GCash number the cash is sent to. No approval step either way.
 */
export function RefundChoice({ booking, refund }: { booking: Booking; refund: Refund }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const [gcash, setGcash] = useState(booking.refundGcash ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!user || user.id !== booking.travelerId) return null;
  const amount = refund.amount + (refund.fundCredit ?? 0);
  const creditOffered = refundSender(booking) === "admin";

  const run = (fn: () => void) => {
    setError(null);
    try {
      fn();
      return true;
    } catch (e) {
      setError(e instanceof RuleError ? e.message : "Something went wrong. Try again.");
      return false;
    }
  };
  const saveNumber = (e: FormEvent) => {
    e.preventDefault();
    if (!gcashNumber(gcash)) {
      setError(PHONE_ERROR);
      return;
    }
    setConfirming(true);
  };
  const confirmNumber = () => {
    setConfirming(false);
    if (run(() => repo.setRefundGcash({ bookingId: booking.id, travelerId: user.id, gcash }))) setSaved(true);
  };

  return (
    <div className="mt-3 space-y-3 rounded-md border border-line bg-paper p-3.5" data-testid="refund-choice">
      {creditOffered ? (
        <div>
          <p className="font-semibold">
            Take <Money amount={amount} /> as Lakbay credit
          </p>
          <p className="text-sm text-ink-2">No fee. Usable on any trip of any organizer for 365 days, and added at once.</p>
          <Button type="button" variant="primary" className="mt-2 max-sm:w-full" onClick={() => run(() => repo.takeAsCredit({ refundId: refund.id, travelerId: user.id }))}>
            <Icon name="refund" size={18} />
            Take as Lakbay credit
          </Button>
        </div>
      ) : null}
      <p className="text-sm text-ink-2">
        A cash refund arrives within {REFUND_DAYS} days, by <span className="tabular">{formatDate(refundDueBy(refund))}</span>.
      </p>
      <form onSubmit={saveNumber} aria-label="GCash number for a cash refund">
        <Field
          label={creditOffered ? "Or get cash: your GCash number" : "Your GCash number for the refund"}
          hint={booking.refundGcash ? "The refund is sent to this number. You can correct it until it is sent." : "Cash is sent to this number, then recorded here with its reference."}
        >
          {(ids) => (
            <Input {...ids} type="tel" placeholder="+63 917 123 4567" inputMode="tel" autoComplete="off" maxLength={20} value={gcash} onChange={(e) => setGcash(e.target.value)} className="font-mono tabular" />
          )}
        </Field>
        <Button type="submit" variant="secondary" className="mt-2 max-sm:w-full">
          {booking.refundGcash ? "Update GCash number" : "Save GCash number"}
        </Button>
      </form>
      <ConfirmNumberDialog open={confirming} number={gcashNumber(gcash) ?? ""} onYes={confirmNumber} onChange={() => setConfirming(false)} />
      {saved && !error ? <p role="status" className="text-sm text-ink-2">Saved. The refund is sent to {gcashNumber(gcash)}.</p> : null}
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="Not saved">
            {error}
          </Notice>
        </div>
      ) : null}
    </div>
  );
}
