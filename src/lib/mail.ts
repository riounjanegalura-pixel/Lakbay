/**
 * Email through Brevo, used only by the API routes: the key never reaches the browser.
 * https://developers.brevo.com/reference/sendtransacemail
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

const key = () => process.env.BREVO_API_KEY?.trim() ?? "";
const from = () => process.env.MAIL_FROM_ADDRESS?.trim() ?? "";

/** Without both values nothing is sent and the app keeps its demo code step. */
export const mailReady = () => !!key() && !!from();

/** Sample accounts use .test addresses, which can never receive mail. */
export const isSampleEmail = (email: string) => /\.test$/i.test(email.trim());

export async function sendMail({ to, subject, text, html }: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    cache: "no-store",
    headers: { "api-key": key(), "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { email: from(), name: process.env.MAIL_FROM_NAME?.trim() || "Lakbay" }, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${await res.text()}`);
}

/* The code is not stored anywhere: the browser holds a signature of (email, code, expiry) that only the server can make. */
const MINUTES = 10;
const MAX_TRIES = 5;
/** Best effort: each server instance counts its own wrong tries. */
const tries = new Map<string, number>();

const sign = (email: string, code: string, expires: number) =>
  createHmac("sha256", key()).update(`${email.trim().toLowerCase()}|${code}|${expires}`).digest("hex");

export function makeCode(email: string, now = Date.now()): { code: string; token: string } {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expires = now + MINUTES * 60_000;
  return { code, token: `${expires}.${sign(email, code, expires)}` };
}

export function checkCode(email: string, code: string, token: string, now = Date.now()): "ok" | "wrong" | "expired" {
  const [until, signature = ""] = token.split(".");
  const expires = Number(until);
  if (!(expires > now) || (tries.get(signature) ?? 0) >= MAX_TRIES) return "expired";
  const right = Buffer.from(sign(email, code, expires));
  const given = Buffer.from(signature);
  if (right.length === given.length && timingSafeEqual(right, given)) return "ok";
  tries.set(signature, (tries.get(signature) ?? 0) + 1);
  return "wrong";
}

/** The notices worth an email. Everything else stays inside the app. */
export const EMAILED = new Set([
  "Request approved",
  "Request declined",
  "Booking confirmed",
  "Payment verified",
  "Part payment received",
  "Payment received",
  "Booking cancelled",
  "Departure cancelled",
  "The trip dates changed",
  "Your account is suspended",
  "Your organizer is suspended",
  "Refund sent",
  "Refund approved",
  "Refund rejected",
  "Receipt rejected",
  "Balance due soon",
  "Balance overdue",
  "Meeting details changed",
  "Request expired",
  "Travel fund expires soon",
]);
