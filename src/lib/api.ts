import { PayMongoError } from "./paymongo";

/** Reads a JSON body and checks that each named field is an id of the expected shape. */
export async function ids<K extends string>(request: Request, shape: Record<K, RegExp>): Promise<Record<K, string> | null> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return null;
  for (const [key, pattern] of Object.entries(shape) as [K, RegExp][]) {
    const v = body[key];
    if (typeof v !== "string" || !pattern.test(v)) return null;
  }
  return body as Record<K, string>;
}

const hits = new Map<string, number[]>();

/** A 429 once one visitor passed `max` calls in the window. Best effort: each server instance counts its own. */
export function tooMany(request: Request, name: string, max: number, windowMs: number, now = Date.now()): Response | null {
  const who = `${name}|${request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local"}`;
  const recent = (hits.get(who) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return Response.json({ error: "Too many tries. Wait a few minutes." }, { status: 429 });
  hits.set(who, [...recent, now]);
  return null;
}

export const INTENT_ID = /^pi_[A-Za-z0-9]{6,64}$/;
export const BOOKING_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const bad = () => Response.json({ error: "That request is not valid." }, { status: 400 });

/** A message fit to show, never the key or a stack. */
export function failed(e: unknown) {
  if (e instanceof PayMongoError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "PayMongo could not be reached. Try again." }, { status: 502 });
}

/** The email could not go out. Logs a short line only: never the key, the request or an attachment. */
export function mailFailed(e: unknown) {
  console.error(`Mail failed: ${e instanceof Error ? e.message.slice(0, 200) : "unknown error"}`);
  return Response.json({ error: "The email could not be sent. Try again." }, { status: 502 });
}
