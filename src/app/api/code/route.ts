import { bad, ids, tooMany } from "@/lib/api";
import { isSampleEmail, mailReady, makeCode, sendMail } from "@/lib/mail";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const lastSent = new Map<string, number>();

/** Emails a 6-digit code and returns the token that goes with it. */
export async function POST(request: Request) {
  const body = await ids(request, { email: EMAIL });
  if (!body) return bad();
  if (!mailReady() || isSampleEmail(body.email)) return Response.json({ demo: true });
  const limited = tooMany(request, "code", 10, 600_000);
  if (limited) return limited;
  const address = body.email.toLowerCase();
  if (Date.now() - (lastSent.get(address) ?? 0) < 30_000) return Response.json({ error: "A code was just sent. Wait half a minute, then ask again." }, { status: 429 });
  const { code, token } = makeCode(address);
  try {
    await sendMail(address, `${code} is your Lakbay code`, `Your Lakbay code is ${code}.\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.`);
  } catch (e) {
    console.error(e);
    return Response.json({ error: "We could not send the email. Try again in a moment." }, { status: 502 });
  }
  lastSent.set(address, Date.now());
  return Response.json({ token });
}
