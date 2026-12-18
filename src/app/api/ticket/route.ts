import { BOOKING_ID, bad, mailFailed, tooMany } from "@/lib/api";
import { ticketRefusal } from "@/lib/db/rules";
import { supabaseConfig } from "@/lib/db/sync";
import type { DbState } from "@/lib/db/types";
import { noticeMail } from "@/lib/mail-html";
import { isSampleEmail, mailReady, sendMail } from "@/lib/mail";
import { ticketOrganizer, ticketRecipient } from "@/lib/ticket-auth";
import { TICKET_MAX_BYTES, safeFileName, ticketBytesMatch, ticketFileProblem } from "@/lib/ticket-file";

const refuse = (error: string, status = 400) => Response.json({ error }, { status });
const MAX_BOOKINGS = 25;
type Result = { bookingId: string; sent: boolean; reason?: string };
const notSent = (reason: string, bookingIds: string[]) => Response.json({ sent: false, reason, results: bookingIds.map((bookingId) => ({ bookingId, sent: false, reason })) });

/** Up to 25 emails go out one after another, so give the function room. */
export const maxDuration = 60;

/**
 * Emails a transport ticket (flight, bus, ferry) the organizer booked outside Lakbay to the people who booked.
 * The form carries multiple files for a single booking, or one shared file for multiple `bookingId` fields (1 to 25, repeats ignored); each booker gets the same file.
 * The file only passes through to the email: it is never stored and never logged.
 *
 * The file, the rate limit and the organizer's sign-in are checked once per request. Then each booking is handled on
 * its own: not allowed, no booker or a sample email address means skipped, a mail failure means failed. The answer is
 * `{ sent, reason?, results[] }`: `sent` is true only when every booking was emailed, `reason` is the first problem and
 * `results` lists each booking. With one booking the old answers stay: 409 when the ticket is not allowed and 502 when
 * the email could not go out.
 *
 * If the request is cut off (a timeout, a lost connection) some emails may already be out and the answer is lost:
 * the caller must resend only the bookings it has not seen as sent.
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
  const ids = form.getAll("bookingId");
  const email = form.get("email");
  const password = form.get("password");
  const files = form.getAll("file");
  const passengers = form.getAll("passenger");
  if (!ids.length || !ids.every((id): id is string => typeof id === "string" && BOOKING_ID.test(id))) return bad();
  const bookingIds = [...new Set(ids)];
  if (bookingIds.length > MAX_BOOKINGS) return refuse(`Choose up to ${MAX_BOOKINGS} bookings at a time.`);
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) return bad();
  if (!files.length) return refuse("Choose the ticket file.");
  if ((files.length > 1 || passengers.length) && bookingIds.length > 1) return refuse("Select one booking for multiple tickets.");
  const attachments = [];
  let total = 0;
  for (const file of files) {
    if (!(file instanceof File)) return refuse("Choose the ticket file.");
    const problem = ticketFileProblem(file);
    if (problem) return refuse(problem);
    total += file.size;
    if (total > TICKET_MAX_BYTES) return refuse("Choose ticket files totaling up to 4 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!ticketBytesMatch(file.name, bytes)) return refuse("That file is not a real PDF, JPG or PNG. Choose the ticket file again.");
    attachments.push({ name: safeFileName(file.name), base64: Buffer.from(bytes).toString("base64") });
  }

  const config = supabaseConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!mailReady() || !config) return notSent("Email is not set up on this server, so the ticket was not sent.", bookingIds);

  const res = await fetch(`${config.url}/rest/v1/lakbay_state?id=eq.main&select=data`, { headers: { apikey: config.key }, cache: "no-store" }).catch(() => null);
  const data = res?.ok ? ((await res.json()) as { data: DbState }[])[0]?.data : undefined;
  if (!data) return refuse("The trip records could not be read. Try again.", 502);

  const organizer = await ticketOrganizer(data.users, email, password);
  if (!organizer) return refuse("That email and password do not match an organizer account.", 401);

  const single = bookingIds.length === 1;
  const brand = data.organizers.find((o) => o.userId === organizer.id)?.brand || organizer.name;
  const name = attachments.map((file) => file.name).join(", ");
  const origin = new URL(request.url).origin;
  const results: Result[] = [];
  const done = (bookingId: string, reason?: string) => results.push(reason ? { bookingId, sent: false, reason } : { bookingId, sent: true });

  for (const bookingId of bookingIds) {
    const refusal = ticketRefusal(data, bookingId, organizer.id);
    if (refusal) {
      if (single) return refuse(refusal, 409);
      done(bookingId, refusal);
      continue;
    }
    // Always the booker's address from the record, never one from the request.
    const booker = ticketRecipient(data, bookingId);
    if (!booker) {
      if (single) return refuse("Booking not found.", 409);
      done(bookingId, "Booking not found.");
      continue;
    }
    if (isSampleEmail(booker.email)) {
      done(bookingId, "This joiner has a sample email address, so no email was sent.");
      continue;
    }
    const booking = data.bookings.find((b) => b.id === bookingId)!;
    const roster = booking.travelerNames;
    const group = roster.length > 1;
    if ((group || passengers.length) && (!single || passengers.length !== roster.length ||
        attachments.length !== roster.length || roster.some((name, i) => name !== passengers[i]))) {
      const reason = "Select this booking alone and attach one ticket for each current passenger.";
      if (single) return refuse(reason, 409);
      done(bookingId, reason);
      continue;
    }
    if (group && new Set(attachments.map((file) => file.base64)).size !== attachments.length) {
      return refuse("Two passengers have the same ticket. Choose a different file for each passenger.");
    }
    const tickets = group ? attachments.map((file, i) => ({
      ...file,
      name: safeFileName((i + 1) + "-" + safeFileName(roster[i]) + "-" + file.name),
    })) : attachments;
    const trip = data.packages.find((p) => p.id === booking.packageId)!.content.name;
    try {
      await sendMail({
        to: booker.email,
        ...noticeMail({
          name: booker.name,
          title: group ? "Your transport tickets" : "Your transport ticket",
          body: attachments.length > 1 ? `Your transport tickets for ${trip} are attached. Keep them with you on the trip.` : `${brand} booked your transport for ${trip} and sent you the ticket. It is attached to this email as ${name}. Keep it with you on the trip.`,
          url: `${origin}/bookings/${bookingId}`,
          cta: "Open your booking",
          rows: [["Booking", bookingId], ...(group ? roster.map((passenger, i): [string, string] => ["Ticket " + (i + 1), passenger]) : [])],
        }),
        attachment: tickets,
      });
      done(bookingId);
    } catch (e) {
      const failed = mailFailed(e);
      if (single) return failed;
      done(bookingId, ((await failed.json()) as { error: string }).error);
    }
  }
  const first = results.find((r) => !r.sent);
  return Response.json({ sent: !first, ...(first && { reason: first.reason }), results });
}
