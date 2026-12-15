"use client";

import { useEffect } from "react";
import { repo, useDb } from "@/lib/db/repo";
import { askQr } from "@/lib/qr-client";

const EVERY_MS = 4000;

/**
 * Asks PayMongo about every code still waiting, from whichever page is open, so a payment is
 * recorded even if the traveler left the payment page to use their banking app.
 */
export function QrWatcher() {
  const db = useDb();
  const waiting = db?.bookings.flatMap((b) => [b.qr, ...(b.droppedQr ?? [])].flatMap((q) => (q ? [`${b.id} ${q.intentId}`] : []))).join(",") ?? "";

  useEffect(() => {
    if (!waiting) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      for (const pair of document.hidden ? [] : waiting.split(",")) {
        const [bookingId, intentId] = pair.split(" ");
        try {
          const answer = await askQr(bookingId, intentId);
          if (off) return;
          if (answer.state === "paid") repo.settleQrPayment({ bookingId, intentId, paymentId: answer.paymentId });
          else if (answer.state === "expired") repo.dropQrPayment({ bookingId, intentId });
        } catch {
          // Offline, or this site has no key for that code: leave it and ask again.
        }
      }
      if (!off) timer = setTimeout(check, EVERY_MS);
    };
    timer = setTimeout(check, EVERY_MS);
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [waiting]);

  return null;
}
