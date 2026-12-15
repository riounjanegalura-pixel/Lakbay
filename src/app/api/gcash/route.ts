import { BOOKING_ID, bad, failed, ids, tooMany } from "@/lib/api";
import { createGcash } from "@/lib/paymongo";

/** Starts a GCash payment for a booking. GCash returns to the site the payment was started on (the browser's Origin). */
export async function POST(request: Request) {
  const input = await ids(request, { bookingId: BOOKING_ID });
  if (!input) return bad();
  const limited = tooMany(request, "qr", 20, 600_000);
  if (limited) return limited;
  try {
    const back = new URL(`/bookings/${input.bookingId}/pay`, request.headers.get("origin") ?? request.url);
    return Response.json(await createGcash(input.bookingId, back.toString()));
  } catch (e) {
    return failed(e);
  }
}
