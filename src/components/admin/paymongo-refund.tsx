"use client";

import { useRef, useState } from "react";
import type { Payment, Refund } from "@/lib/db/repo";
import { refundQrPayment } from "@/lib/qr-client";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/surface";

/**
 * The QR payments PayMongo can send back for this booking. None when any money came another way
 * (that has to be sent by hand) or when PayMongo already refunded this booking once.
 */
export function refundableQr(payments: Payment[], refunds: Refund[]): string[] {
  const money = payments.filter((p) => p.status === "verified" && p.method !== "fund");
  if (!money.every((p) => p.method === "qr") || refunds.some((r) => r.claimLinks?.length)) return [];
  return money.flatMap((p) => (p.intentId ? [p.intentId] : []));
}

/** One click: PayMongo makes the claim pages, and the refund is recorded with them. */
export function PayMongoRefund({ intentIds, test, onDone }: { intentIds: string[]; test: boolean; onDone: (reference: string, claimLinks: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  // Kept across tries, so a retry only asks for the payments that have not gone back yet.
  const sent = useRef(new Map<string, { refundId: string; claimUrl: string | null }>());

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    let why = "";
    for (const intentId of intentIds) {
      if (sent.current.has(intentId)) continue;
      try {
        sent.current.set(intentId, await refundQrPayment(intentId));
      } catch (e) {
        why = e instanceof Error ? e.message : "PayMongo could not be reached.";
      }
    }
    const done = intentIds.flatMap((id) => sent.current.get(id) ?? []);
    const references = done.map((d) => d.refundId).join(", ");
    // Recorded only when every payment went back: a recorded refund can take no more.
    if (done.length < intentIds.length) setError(done.length ? `${done.length} of ${intentIds.length} went back (${references}). ${why} Try again, or record the rest by hand.` : why);
    else {
      try {
        onDone(references, done.flatMap((d) => (d.claimUrl ? [d.claimUrl] : [])));
      } catch (e) {
        setError(`PayMongo started the refund (${references}) but it was not recorded: ${e instanceof Error ? e.message : "try again"}.`);
      }
    }
    sending.current = false;
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      <Button type="button" variant="primary" loading={busy} onClick={send}>
        {busy ? "Asking PayMongo" : test ? "Simulate refund" : "Refund through PayMongo"}
      </Button>
      <p className="text-sm text-ink-3">
        {test ? "Test mode: no money moves. Lakbay records a test reference." : "If PayMongo gives a claim page, the traveler finds it on their booking."}
      </p>
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="The refund didn't go through">
            {error} Record a reference below instead.
          </Notice>
        </div>
      ) : null}
    </div>
  );
}
