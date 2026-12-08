import { BOOKING_ID, bad, failed, ids } from "@/lib/api";
import { createQr } from "@/lib/paymongo";

/** Makes a QR Ph code for a booking. */
export async function POST(request: Request) {
  const input = await ids(request, { bookingId: BOOKING_ID });
  if (!input) return bad();
  try {
    return Response.json(await createQr(input.bookingId));
  } catch (e) {
    return failed(e);
  }
}
