import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkQr, createQr, refundQr } from "./paymongo";

type Call = { url: string; method: string; auth: string; body: Record<string, unknown> | null };
let calls: Call[] = [];

/** Answers each PayMongo call in turn. */
function answer(...replies: [number, object][]) {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, method: init.method!, auth: headers.Authorization, body: init.body ? JSON.parse(init.body as string).data.attributes : null });
    const [status, json] = replies.shift()!;
    return new Response(JSON.stringify(json), { status });
  });
}
const data = (id: string, attributes: object): [number, object] => [200, { data: { id, attributes } }];
const mine = { app: "lakbay", booking: "bk_1" };
const paid = { id: "pay_1", attributes: { status: "paid", amount: 100 } };

beforeEach(() => {
  calls = [];
  vi.stubEnv("PAYMONGO_SECRET_KEY", "sk_test_x");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("PayMongo QR", () => {
  it("charges exactly one peso and returns the code", async () => {
    answer(data("pi_abc123", {}), data("pm_1", {}), data("pi_abc123", { next_action: { code: { image_url: "aGVsbG8=" } } }));
    expect(await createQr("bk_1")).toEqual({ intentId: "pi_abc123", image: "data:image/png;base64,aGVsbG8=", test: true });
    expect(calls[0].body).toMatchObject({ amount: 100, currency: "PHP", payment_method_allowed: ["qrph"], metadata: mine });
    expect(calls[2].url).toBe("https://api.paymongo.com/v1/payment_intents/pi_abc123/attach");
    expect(calls[2].body).toEqual({ payment_method: "pm_1" });
    expect(calls[0].auth).toBe(`Basic ${Buffer.from("sk_test_x:").toString("base64")}`);
  });

  it("with a test key sends back the page that simulates the payment, wherever it sits", async () => {
    for (const next_action of [
      { code: { image_url: "aGk=", test_url: "https://test.paymongo.com/pay" } },
      { code: { image_url: "aGk=" }, test_url: "https://test.paymongo.com/pay" },
    ]) {
      answer(data("pi_abc123", {}), data("pm_1", {}), data("pi_abc123", { next_action }));
      expect(await createQr("bk_1")).toMatchObject({ test: true, testUrl: "https://test.paymongo.com/pay" });
    }
  });

  it("with a live key never marks a code as a test", async () => {
    vi.stubEnv("PAYMONGO_SECRET_KEY", "sk_live_x");
    const attached = { next_action: { code: { image_url: "aGk=", test_url: "https://test.paymongo.com/pay" } } };
    answer(data("pi_abc123", {}), data("pm_1", {}), data("pi_abc123", attached));
    expect(await createQr("bk_1")).toEqual({ intentId: "pi_abc123", image: "data:image/png;base64,aGk=" });
  });

  it("says it isn't set up without a key, and calls nobody", async () => {
    vi.stubEnv("PAYMONGO_SECRET_KEY", "");
    answer();
    await expect(createQr("bk_1")).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(0);
  });

  it("passes on PayMongo's reason", async () => {
    answer([400, { errors: [{ code: "parameter_invalid", detail: "QR Ph is not enabled." }] }]);
    await expect(createQr("bk_1")).rejects.toThrow("QR Ph is not enabled.");
  });

  it("reads paid, waiting and expired", async () => {
    const now = 1_000_000_000_000;
    const fresh = now / 1000 - 60;
    answer(data("pi_1", { status: "succeeded", metadata: mine, payments: [paid] }));
    expect(await checkQr("pi_1", "bk_1", now)).toEqual({ state: "paid", paymentId: "pay_1" });
    answer(data("pi_1", { status: "awaiting_next_action", metadata: mine, created_at: fresh }));
    expect(await checkQr("pi_1", "bk_1", now)).toEqual({ state: "waiting" });
    answer(data("pi_1", { status: "awaiting_next_action", metadata: mine, created_at: now / 1000 - 3600 }));
    expect(await checkQr("pi_1", "bk_1", now)).toEqual({ state: "expired" });
    answer(data("pi_1", { status: "processing", metadata: mine, created_at: now / 1000 - 3600 }));
    expect(await checkQr("pi_1", "bk_1", now)).toEqual({ state: "waiting" });
    answer(data("pi_1", { status: "awaiting_payment_method", metadata: mine, created_at: fresh }));
    expect(await checkQr("pi_1", "bk_1", now)).toEqual({ state: "expired" });
  });

  it("refuses a payment that is not Lakbay's, or is for another booking", async () => {
    answer(data("pi_1", { status: "succeeded", metadata: null, payments: [paid] }));
    await expect(checkQr("pi_1", "bk_1")).rejects.toMatchObject({ status: 404 });
    answer(data("pi_1", { status: "succeeded", metadata: mine, payments: [paid] }));
    await expect(checkQr("pi_1", "bk_2")).rejects.toMatchObject({ status: 404 });
    answer(data("pi_1", { status: "succeeded", metadata: { app: "parish" }, payments: [paid] }));
    await expect(refundQr("pi_1")).rejects.toMatchObject({ status: 404 });
    expect(calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("in test mode only simulates the refund, after checking the code was paid", async () => {
    answer(data("pi_abc123", { metadata: mine, payments: [paid] }));
    expect(await refundQr("pi_abc123")).toEqual({ refundId: "TEST-REFUND-ABC123", claimUrl: null, test: true });
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
  });

  it("with a live key refunds through the QR refunds host and returns the claim page", async () => {
    vi.stubEnv("PAYMONGO_SECRET_KEY", "sk_live_x");
    answer(data("pi_1", { metadata: mine, payments: [paid] }), data("ref_1", { transfer_link: "https://transfer.paymongo.com/x" }));
    expect(await refundQr("pi_1")).toEqual({ refundId: "ref_1", claimUrl: "https://transfer.paymongo.com/x" });
    expect(calls[1].url).toBe("https://refunds-api.paymongo.com/v1/refunds");
    expect(calls[1].body).toMatchObject({ payment_id: "pay_1", amount: 100, reason: "others" });
  });

  it("does not refund a code nobody paid", async () => {
    answer(data("pi_1", { metadata: mine, payments: [] }));
    await expect(refundQr("pi_1")).rejects.toMatchObject({ status: 409 });
    expect(calls).toHaveLength(1);
  });
});
