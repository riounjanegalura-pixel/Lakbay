import { INTENT_ID, bad, failed, ids, tooMany } from "@/lib/api";
import { refundQr } from "@/lib/paymongo";

/**
 * Refunds one Lakbay QR payment (₱1 in this demo).
 * Anyone can call this route, and a live refund answers with the page that claims the money, so it runs only in test
 * mode. TODO when real sign-in lands: allow live refunds for a signed-in admin.
 */
export async function POST(request: Request) {
  const input = await ids(request, { intentId: INTENT_ID });
  if (!input) return bad();
  if (!process.env.PAYMONGO_SECRET_KEY?.trim().startsWith("sk_test_"))
    return Response.json({ error: "Automatic refunds are off until admin sign-in is added." }, { status: 403 });
  const limited = tooMany(request, "refund", 20, 600_000);
  if (limited) return limited;
  try {
    return Response.json(await refundQr(input.intentId));
  } catch (e) {
    return failed(e);
  }
}
