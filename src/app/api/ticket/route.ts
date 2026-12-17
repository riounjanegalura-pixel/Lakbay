import { BOOKING_ID, bad, mailFailed, tooMany } from "@/lib/api";
import { ticketRefusal } from "@/lib/db/rules";
import { supabaseConfig } from "@/lib/db/sync";
import type { DbState } from "@/lib/db/types";
import { noticeMail } from "@/lib/mail-html";
import { isSampleEmail, mailReady, sendMail } from "@/lib/mail";
import { ticketOrganizer, ticketRecipient } from "@/lib/ticket-auth";
import { TICKET_MAX_BYTES, safeFileName, ticketBytesMatch, ticketFileProblem } from "@/lib/ticket-file";

const refuse = (error: string, status = 400) => Response.json({ error }, { status });
const notSent = (reason: string) => Response.json({ sent: false, reason });

/**
 * Emails a transport ticket (flight, bus, ferry) the organizer booked outside Lakbay to the person who booked.
 * The file only passes through to the email: it is never stored and never logged.
 *
 * The organizer's email and password stop casual misuse only. The shared record (with its password hashes) is
 * readable with the public key, so real protection needs server-side sign-in.
 */
export async function POST(request: Request) {
  const limited = tooMany(request, "ticket", 10, 600_000);
  if (limited) return limited;
  // Vercel stops bodies over 4.5 MB before they reach this code; this answers in plain words when the size is declared.
  if (Number(request.headers.get("content-length") ?? 0) > TICKET_MAX_BYTES + 256 * 1024) return refuse("That file is over 4 MB. Choose a smaller file.", 413);

  const form = await request.formData().catch(() => null);
  if (!form) return bad();
  const bookingId = form.get("bookingId");
  const email = form.get("email");
  const password = form.get("password");
  const file = form.get("file");
  if (typeof bookingId !== "string" || !BOOKING_ID.test(bookingId) || typeof email !== "string" || typeof password !== "string" || !email || !password) return bad();
  if (!(file instanceof File)) return refuse("Choose the ticket file.");
  const problem = ticketFileProblem(file);
  if (problem) return refuse(problem);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > TICKET_MAX_BYTES) return refuse("That file is over 4 MB. Choose a smaller file.");
  if (!ticketBytesMatch(file.name, bytes)) return refuse("That file is not a real PDF, JPG or PNG. Choose the ticket file again.");

  const config = supabaseConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!mailReady() || !config) return notSent("Email is not set up on this server, so the ticket was not sent.");

  const res = await fetch(`${config.url}/rest/v1/lakbay_state?id=eq.main&select=data`, { headers: { apikey: config.key }, cache: "no-store" }).catch(() => null);
  const data = res?.ok ? ((await res.json()) as { data: DbState }[])[0]?.data : undefined;
  if (!data) return refuse("The trip records could not be read. Try again.", 502);

  const organizer = await ticketOrganizer(data.users, email, password);
  if (!organizer) return refuse("That email and password do not match an organizer account.", 401);
  const refusal = ticketRefusal(data, bookingId, organizer.id);
  if (refusal) return refuse(refusal, 409);

  // Always the booker's address from the record, never one from the request.
  const booker = ticketRecipient(data, bookingId);
  if (!booker) return refuse("Booking not found.", 409);
  if (isSampleEmail(booker.email)) return notSent("This joiner has a sample email address, so no email was sent.");

  const booking = data.bookings.find((b) => b.id === bookingId)!;
  const trip = data.packages.find((p) => p.id === booking.packageId)!.content.name;
  const brand = data.organizers.find((o) => o.userId === organizer.id)?.brand || organizer.name;
  const name = safeFileName(file.name);
  try {
    await sendMail({
      to: booker.email,
      ...noticeMail({
        name: booker.name,
        title: "Your transport ticket",
        body: `${brand} booked your transport for ${trip} and sent you the ticket. It is attached to this email as ${name}. Keep it with you on the trip.`,
        url: `${new URL(request.url).origin}/bookings/${bookingId}`,
        cta: "Open your booking",
        rows: [["Booking", bookingId]],
      }),
      attachment: { name, base64: Buffer.from(bytes).toString("base64") },
    });
  } catch (e) {
    return mailFailed(e);
  }
  return Response.json({ sent: true });
}
