/** Calls to Lakbay's own payment routes. Throws with a message fit to show. */
async function post<T>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !json) throw new Error(json?.error ?? "That didn't work. Try again.");
  return json;
}

export const makeQr = (bookingId: string) => post<{ intentId: string; image: string; test?: boolean; testUrl?: string }>("/api/qr", { bookingId });
export const makeGcash = (bookingId: string) => post<{ intentId: string; image: string; channel: "gcash"; payUrl: string; test?: boolean }>("/api/gcash", { bookingId });
export const askQr = (bookingId: string, intentId: string) =>
  post<{ state: "waiting" | "expired" } | { state: "paid"; paymentId: string }>("/api/qr/check", { bookingId, intentId });
export const refundQrPayment = (intentId: string) => post<{ refundId: string; claimUrl: string | null; test?: boolean }>("/api/refund", { intentId });
