"use client";

import { useRef, useState } from "react";
import { nowOf, qrPending, repo, useDb, type BookingView } from "@/lib/db/repo";
import { makeQr } from "@/lib/qr-client";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";

/** True of both PayMongo modes: test moves nothing, live charges ₱1. */
const DEMO_CHARGE = "Capstone demo: the amount shown is never charged.";

/** The main way to pay: a QR Ph code any bank or e-wallet app can scan. */
export function QrPay({ v, travelerId }: { v: BookingView; travelerId: string }) {
  const db = useDb();
  const b = v.booking;
  const next = v.nextRequired;
  const qr = db && qrPending(b, nowOf(db)) ? b.qr : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const making = useRef(false);

  const make = async () => {
    if (making.current) return;
    // Never ask PayMongo for a code the booking cannot take (a payment under Lakbay's review blocks new payments).
    if (v.lateReviewWaiting || !v.nextRequired) {
      setError("Lakbay is reviewing a payment on this booking, so nothing can be paid until it is decided.");
      return;
    }
    making.current = true;
    setBusy(true);
    setError(null);
    try {
      const code = await makeQr(b.id);
      repo.startQrPayment({ bookingId: b.id, travelerId, ...code });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    }
    making.current = false;
    setBusy(false);
  };

  return (
    <section aria-labelledby="qr-h" className="space-y-4">
      <h2 id="qr-h" className="text-xl font-bold">
        Pay <Money amount={qr?.amount ?? next?.amount ?? 0} /> by QR
      </h2>
      {qr ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-card p-5 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL from PayMongo */}
          <img src={qr.image} alt="QR Ph code to scan" width={256} height={256} className="size-64 max-w-full object-contain" />
          {qr.test ? (
            <>
              <p className="font-semibold">Test mode: do not scan this code.</p>
              {qr.testUrl ? (
                <>
                  <a href={qr.testUrl} target="_blank" rel="noreferrer" className="btn btn-primary">
                    Simulate payment
                  </a>
                  <p className="text-sm text-ink-3">PayMongo opens in a new tab. Approve the test payment there, then come back.</p>
                </>
              ) : (
                <p className="text-sm text-ink-2">PayMongo sent no test page for this code. Upload a receipt below instead.</p>
              )}
            </>
          ) : (
            <>
              <p>Scan with GCash, Maya or your bank app. On this phone? Save the code and open it from the app.</p>
              <p className="text-sm font-semibold">This code charges ₱1.</p>
              <a href={qr.image} download="lakbay-qr.png" className="inline-flex min-h-11 items-center font-semibold text-harbor underline underline-offset-2">
                Save the QR code
              </a>
            </>
          )}
          <p role="status" className="flex items-center gap-2 font-semibold text-harbor-ink">
            <Icon name="hourglass" size={18} />
            Waiting for your payment. This page updates by itself.
          </p>
          <p className="text-sm text-ink-3">The code works for 30 minutes.</p>
        </div>
      ) : (
        <Button type="button" variant="primary" loading={busy} onClick={make}>
          {busy ? "Making your QR code" : "Show QR code"}
        </Button>
      )}
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="The QR code didn't load">
            {error} You can still upload a receipt below.
          </Notice>
        </div>
      ) : null}
      <p className="text-sm text-ink-2">{DEMO_CHARGE}</p>
    </section>
  );
}
