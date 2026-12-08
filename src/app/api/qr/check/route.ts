import { BOOKING_ID, INTENT_ID, bad, failed, ids } from "@/lib/api";
import { checkQr } from "@/lib/paymongo";

/** Asks PayMongo whether a code was paid. A POST so it is never cached. */
export async function POST(request: Request) {
  const input = await ids(request, { intentId: INTENT_ID, bookingId: BOOKING_ID });
  if (!input) return bad();
  try {
    return Response.json(await checkQr(input.intentId, input.bookingId));
  } catch (e) {
    return failed(e);
  }
}
