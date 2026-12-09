import { BOOKING_ID, bad, failed, ids, tooMany } from "@/lib/api";
import { createQr } from "@/lib/paymongo";

/** Makes a QR Ph code for a booking. */
export async function POST(request: Request) {
  const input = await ids(request, { bookingId: BOOKING_ID });
  if (!input) return bad();
  const limited = tooMany(request, "qr", 20, 600_000);
  if (limited) return limited;
  try {
    return Response.json(await createQr(input.bookingId));
  } catch (e) {
    return failed(e);
  }
}
