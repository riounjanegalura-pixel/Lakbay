/**
 * PayMongo QR Ph, used only by the API routes: the secret key never reaches the browser.
 * https://docs.paymongo.com/docs/payment-acceptance-qr-ph-api
 * https://docs.paymongo.com/docs/qrph-refunds
 *
 * With an sk_test_ key no money moves: the code must NOT be scanned (PayMongo says it would process a
 * real transaction), and the payment is simulated on the test page PayMongo sends with the code.
 * https://docs.paymongo.com/docs/payment-acceptance-testing
 */

/** Capstone demo: every code charges ₱1, whatever the booking costs. Not a setting, so nothing can charge the real price by mistake. */
export const QR_CHARGE_CENTAVOS = 100;
/** How long a QR Ph code can be scanned (PayMongo's default). */
const QR_LIFE_MS = 30 * 60 * 1000;

const API = "https://api.paymongo.com/v1";
/** QR Ph refunds have their own host. */
const REFUNDS = "https://refunds-api.paymongo.com/v1/refunds";

export class PayMongoError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

type Resource = { id: string; attributes: Record<string, unknown> };
type Intent = {
  status?: string;
  created_at?: number;
  metadata?: { app?: string; booking?: string } | null;
  next_action?: { code?: { image_url?: string }; redirect?: { url?: string } } | null;
  payment_method_allowed?: string[];
  payments?: { id: string; attributes: { status?: string; amount?: number } }[];
};

async function call(url: string, body?: object): Promise<Resource> {
  const key = process.env.PAYMONGO_SECRET_KEY?.trim();
  if (!key) throw new PayMongoError("QR payment isn't set up on this site yet.", 503);
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify({ data: { attributes: body } }) : undefined,
  });
  const json = (await res.json().catch(() => null)) as { data?: Resource; errors?: { code?: string; detail?: string }[] } | null;
  if (!res.ok || !json?.data) {
    const e = json?.errors?.[0];
    throw new PayMongoError(e?.detail || e?.code || `PayMongo answered ${res.status}.`);
  }
  return json.data;
}

/** The docs name `test_url` without saying where it sits in the answer, so look anywhere inside the next action. */
function testUrlIn(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  for (const [key, v] of Object.entries(value)) {
    if (key === "test_url" && typeof v === "string" && v.startsWith("https://")) return v;
    const inner = testUrlIn(v);
    if (inner) return inner;
  }
  return undefined;
}

const testMode = () => !!process.env.PAYMONGO_SECRET_KEY?.trim().startsWith("sk_test_");

export type QrCode = { intentId: string; image: string; test?: true; testUrl?: string };

export async function createQr(bookingId: string): Promise<QrCode> {
  const intent = await call(`${API}/payment_intents`, {
    amount: QR_CHARGE_CENTAVOS,
    currency: "PHP",
    payment_method_allowed: ["qrph"],
    description: `Lakbay booking ${bookingId}`,
    metadata: { app: "lakbay", booking: bookingId },
  });
  const method = await call(`${API}/payment_methods`, { type: "qrph" });
  const attached = await call(`${API}/payment_intents/${intent.id}/attach`, { payment_method: method.id });
  const action = (attached.attributes as Intent).next_action;
  const code = action?.code?.image_url;
  if (!code) throw new PayMongoError("PayMongo did not send a QR code.");
  const made: QrCode = { intentId: intent.id, image: /^(data:|https:)/.test(code) ? code : `data:image/png;base64,${code}` };
  if (testMode()) {
    made.test = true;
    const url = testUrlIn(action);
    if (url) made.testUrl = url;
  }
  return made;
}

export type GcashStart = { intentId: string; image: ""; channel: "gcash"; payUrl: string; test?: true };

/** Sends the payer to PayMongo's GCash page, which returns them to `returnUrl`. */
export async function createGcash(bookingId: string, returnUrl: string): Promise<GcashStart> {
  const intent = await call(`${API}/payment_intents`, {
    amount: QR_CHARGE_CENTAVOS,
    currency: "PHP",
    payment_method_allowed: ["gcash"],
    description: `Lakbay booking ${bookingId}`,
    metadata: { app: "lakbay", booking: bookingId },
  });
  const method = await call(`${API}/payment_methods`, { type: "gcash" });
  const attached = await call(`${API}/payment_intents/${intent.id}/attach`, { payment_method: method.id, return_url: returnUrl });
  const url = (attached.attributes as Intent).next_action?.redirect?.url;
  if (!url?.startsWith("https://")) throw new PayMongoError("PayMongo did not send a GCash page.");
  return { intentId: intent.id, image: "", channel: "gcash", payUrl: url, ...(testMode() ? { test: true as const } : {}) };
}

/** One of Lakbay's own intents. Anything else on the PayMongo account is refused. */
async function intentOf(intentId: string): Promise<Intent> {
  const a = (await call(`${API}/payment_intents/${intentId}`)).attributes as Intent;
  if (a.metadata?.app !== "lakbay") throw new PayMongoError("That payment is not from Lakbay.", 404);
  return a;
}

const paidPayment = (a: Intent) => a.payments?.find((p) => p.attributes.status === "paid");

export async function checkQr(intentId: string, bookingId: string, now = Date.now()): Promise<{ state: "waiting" | "expired" } | { state: "paid"; paymentId: string }> {
  const a = await intentOf(intentId);
  if (a.metadata?.booking !== bookingId) throw new PayMongoError("That payment is for another booking.", 404);
  const paid = paidPayment(a);
  if (a.status === "succeeded" && paid) return { state: "paid", paymentId: paid.id };
  // "processing" means money may be on its way, however old the code is.
  if (a.status === "processing") return { state: "waiting" };
  const old = !!a.created_at && now - a.created_at * 1000 > QR_LIFE_MS + 60_000;
  return { state: a.status === "awaiting_payment_method" || old ? "expired" : "waiting" };
}

/**
 * Starts the refund of a Lakbay QR payment. PayMongo answers with a page where the payer claims the money.
 * PayMongo refuses QR Ph refunds in test mode, where no money was taken anyway, so there it is only simulated.
 */
export async function refundQr(intentId: string): Promise<{ refundId: string; claimUrl: string | null; test?: true }> {
  const intent = await intentOf(intentId);
  const paid = paidPayment(intent);
  if (!paid) throw new PayMongoError("That code was never paid.", 409);
  if (testMode()) return { refundId: `TEST-REFUND-${intentId.slice(-6).toUpperCase()}`, claimUrl: null, test: true };
  // GCash refunds go back to the wallet through the ordinary API; only QR Ph has its own host and claim page.
  const refund = await call(intent.payment_method_allowed?.includes("gcash") ? `${API}/refunds` : REFUNDS, {
    payment_id: paid.id,
    amount: paid.attributes.amount ?? QR_CHARGE_CENTAVOS,
    reason: "others",
    notes: "Lakbay refund",
  });
  const link = refund.attributes.transfer_link;
  return { refundId: refund.id, claimUrl: typeof link === "string" && link.startsWith("https://") ? link : null };
}
