"use client";

import { useRef, useState } from "react";
import { nowOf, qrPending, repo, useDb, type BookingView } from "@/lib/db/repo";
import { flush } from "@/lib/db/store";
import { askQr, makeGcash, makeQr } from "@/lib/qr-client";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Money, Notice } from "@/components/ui/surface";

/** The two ways to pay, both confirmed by PayMongo with no approval: GCash, or a QR Ph code. */
export function QrPay({ v, travelerId }: { v: BookingView; travelerId: string }) {
  const db = useDb();
  const b = v.booking;
  const next = v.nextRequired;
  const qr = db && qrPending(b, nowOf(db)) ? b.qr : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const making = useRef(false);

  const make = async (way: "gcash" | "qr") => {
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
      if (way === "qr") repo.startQrPayment({ bookingId: b.id, travelerId, ...(await makeQr(b.id)) });
      else {
        const started = await makeGcash(b.id);
        repo.startQrPayment({ bookingId: b.id, travelerId, ...started });
        // Leaving the page would drop an unsent change, and newer data may have refused it (last seat gone).
        const saved = await flush();
        if (saved?.bookings.find((x) => x.id === b.id)?.qr?.intentId === started.intentId) window.location.assign(started.payUrl);
        else setError("The payment could not be saved, so GCash was not opened. Check your connection and this booking, then try again.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    }
    making.current = false;
    setBusy(false);
  };

  /** Sets the waiting payment aside, or records it if PayMongo says it was already paid. It stays watched either way. */
  const switchWay = async () => {
    if (!qr) return;
    setBusy(true);
    setError(null);
    try {
      const answer = await askQr(b.id, qr.intentId);
      if (answer.state === "paid") repo.settleQrPayment({ bookingId: b.id, intentId: qr.intentId, paymentId: answer.paymentId });
      else repo.setAsideQrPayment({ bookingId: b.id, intentId: qr.intentId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="qr-h" className="space-y-4">
      <h2 id="qr-h" className="text-xl font-bold">
        Pay <Money amount={qr?.amount ?? next?.amount ?? 0} />
      </h2>
      {qr?.channel === "gcash" ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-card p-5 text-center">
          <a href={qr.payUrl} className="btn btn-primary">
            Continue to GCash
          </a>
          {qr.test ? <p className="text-sm text-ink-3">Test mode: approve the test payment on PayMongo&apos;s page. No money moves.</p> : <p className="text-sm font-semibold">GCash charges ₱1.</p>}
          <p role="status" className="flex items-center gap-2 font-semibold text-harbor-ink">
            <Icon name="hourglass" size={18} />
            Waiting for your payment. This page updates by itself.
          </p>
        </div>
      ) : qr ? (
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
                <p className="text-sm text-ink-2">PayMongo sent no test page for this code. Pay with GCash instead.</p>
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
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="primary" loading={busy} onClick={() => make("gcash")}>
            Pay with GCash
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => make("qr")}>
            Show QR code
          </Button>
        </div>
      )}
      {qr ? (
        <Button type="button" variant="secondary" loading={busy} onClick={switchWay}>
          Choose another way to pay
        </Button>
      ) : null}
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="The payment didn't start">
            {error}
          </Notice>
        </div>
      ) : null}
          </section>
  );
}
