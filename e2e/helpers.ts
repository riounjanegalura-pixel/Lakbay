import { expect, type Page } from "@playwright/test";

export const EMAILS = {
  ana: "ana@example.test",
  ben: "ben@example.test",
  marco: "marco@example.test",
  liza: "liza@example.test",
  admin: "admin@example.test",
};

/** Sign in at /login with email and the shared demo password, replacing any current session. */
export async function signInAs(page: Page, email: string) {
  await page.goto("/login");
  const out = page.getByRole("button", { name: "Sign out" });
  const email_ = page.getByLabel("Email");
  // The page hydrates first: wait for whichever state it settles in.
  await expect(out.or(email_)).toBeVisible();
  if (await out.isVisible()) await out.click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("lakbay-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** A YYYY-MM-DD date `days` from now, in local time. */
export function dateIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Ben requests one seat on the named trip (pay in full) and lands on his booking. */
export async function requestSeat(page: Page, tripName: RegExp, who = "Ben Lim") {
  await page.goto("/trips");
  await page.getByRole("link", { name: tripName }).first().click();
  // On a phone the bar first says "Choose joiners", then turns into "Book this trip".
  const choose = page.getByRole("link", { name: /choose joiners/i });
  const request = page.getByRole("link", { name: /book this trip/i }).first();
  await choose.or(request).first().waitFor();
  if (await choose.isVisible()) await choose.click();
  await request.click();
  await page.getByLabel("Joiner 1: your full name").fill(who);
  // A date picker with separate month, day and year parts; typing moves along on its own.
  await page.getByRole("group", { name: "Joiner 1: birth date" }).getByRole("spinbutton", { name: "Month" }).click();
  await page.keyboard.type("04121995");
  await page.getByLabel("Contact name").fill("Lita Lim");
  await page.getByLabel("Contact phone").fill("0917 555 0142");
  await page.getByRole("radio", { name: /pay in full/i }).check();
  await page.getByRole("button", { name: /book for 1 joiner/i }).click();
  const terms = page.getByRole("dialog", { name: "Before you book" });
  await terms.getByRole("checkbox").check();
  await terms.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/\/bookings\//);
}

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** Stands in for PayMongo: tests never move real money. */
export async function fakePayMongo(page: Page) {
  const fake = { paid: false, refunded: [] as string[] };
  await page.route("**/api/qr", (r) => r.fulfill({ json: { intentId: "pi_test12345", image: PNG, test: true, testUrl: "https://test.paymongo.com/simulate" } }));
  await page.route("**/api/qr/check", (r) => r.fulfill({ json: fake.paid ? { state: "paid", paymentId: "pay_test1" } : { state: "waiting" } }));
  await page.route("**/api/refund", (r) => {
    fake.refunded.push(r.request().postDataJSON().intentId);
    return r.fulfill({ json: { refundId: "TEST-REFUND-T12345", claimUrl: null, test: true } });
  });
  return fake;
}

/** Complete an isolated QR payment and wait for the confirmed booking. */
export async function payByQr(page: Page) {
  const payment = await fakePayMongo(page);
  payment.paid = true;
  await page.getByRole("button", { name: "Show GCash QR code" }).click();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 15000 });
}

/** Opens the first table row that mentions `who`. */
export async function openRecord(page: Page, who: string | RegExp) {
  await page.getByRole("table").locator("tbody tr").filter({ hasText: who }).first().locator("button").first().click();
}

/** "May 1" for a YYYY-MM-DD string, as the app prints the start of a date range. */
export function monthDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Open the named trip from /trips and read how many slots it says are left. */
export async function slotsLeft(page: Page, tripName: RegExp): Promise<number> {
  await page.goto("/trips");
  await page.getByRole("link", { name: tripName }).first().click();
  const text = await page.getByText(/^\d+ slots left$/).innerText();
  return Number(/^(\d+) slots left$/.exec(text)![1]);
}

export const REAL_PASSWORD = "Sturdy-pass9";

/**
 * Signs up a real-address account (not `.test`), with the code server faked: the code is 424242.
 * Sample accounts cannot change their password, so password-change flows need one of these.
 * Leaves the new user signed in; the fake stays for later steps such as /forgot.
 */
export async function signUpReal(page: Page): Promise<string> {
  const email = `real${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;
  await page.route("**/api/code", (r) => r.fulfill({ json: { token: `9999999999999.${"a".repeat(64)}` } }));
  await page.route("**/api/code/check", (r) => r.fulfill({ json: { result: r.request().postDataJSON().code === "424242" ? "ok" : "wrong" } }));
  await page.goto("/signup");
  const out = page.getByRole("button", { name: "Sign out and use another account" });
  const name = page.getByLabel("Full name");
  await expect(out.or(name)).toBeVisible();
  if (await out.isVisible()) await out.click();
  await name.fill("Dana Cruz");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByLabel("Password", { exact: true }).fill(REAL_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("6-digit code").fill("424242");
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signup"));
  return email;
}

/** Signs the current user out through the sign-in page. */
export async function signOutViaLogin(page: Page) {
  await page.goto("/login");
  const out = page.getByRole("button", { name: /^Sign out/ });
  const email = page.getByLabel("Email");
  await expect(out.or(email)).toBeVisible();
  if (await out.isVisible()) await out.click();
  await expect(email).toBeVisible();
}

export async function requestJoinerChange(page: Page) {
  // Traveler asks to change a joiner.
  await signInAs(page, EMAILS.ana);
  await page.goto("/bookings/bk_103");
  await page.getByRole("button", { name: "Someone else going instead?" }).click();
  const swap = page.getByRole("dialog");
  await swap.getByLabel("Who can't go?").selectOption("1");
  await swap.getByLabel("New joiner's full name").fill("Leo Tan");
  await swap.getByLabel("New joiner's birth date").fill("1999-02-03");
  await swap.locator('input[type="file"]').setInputFiles({ name: "id.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await swap.getByRole("button", { name: "Ask the organizer" }).click();
  await expect(page.getByText(/Waiting for .* to approve: Mark Reyes to Leo Tan/)).toBeVisible();
}
