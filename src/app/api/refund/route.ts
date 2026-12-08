import { INTENT_ID, bad, failed, ids } from "@/lib/api";
import { refundQr } from "@/lib/paymongo";

/**
 * Refunds one Lakbay QR payment (₱1 in this demo).
 * TODO when real sign-in lands: only a signed-in admin may call this.
 */
export async function POST(request: Request) {
  const input = await ids(request, { intentId: INTENT_ID });
  if (!input) return bad();
  try {
    return Response.json(await refundQr(input.intentId));
  } catch (e) {
    return failed(e);
  }
}
