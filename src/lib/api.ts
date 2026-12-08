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

export const INTENT_ID = /^pi_[A-Za-z0-9]{6,64}$/;
export const BOOKING_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const bad = () => Response.json({ error: "That request is not valid." }, { status: 400 });

/** A message fit to show, never the key or a stack. */
export function failed(e: unknown) {
  if (e instanceof PayMongoError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "PayMongo could not be reached. Try again." }, { status: 502 });
}
