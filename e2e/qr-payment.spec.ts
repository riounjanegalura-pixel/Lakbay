import { expect, test, type Page } from "@playwright/test";
import { EMAILS, approveRequest, requestSeat, signInAs } from "./helpers";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** Stands in for PayMongo: tests never move real money. */
async function fakePayMongo(page: Page) {
  const fake = { paid: false, refunded: [] as string[] };
  await page.route("**/api/qr", (r) => r.fulfill({ json: { intentId: "pi_test12345", image: PNG, test: true, testUrl: "https://test.paymongo.com/simulate" } }));
  await page.route("**/api/qr/check", (r) => r.fulfill({ json: fake.paid ? { state: "paid", paymentId: "pay_test1" } : { state: "waiting" } }));
  await page.route("**/api/refund", (r) => {
    fake.refunded.push(r.request().postDataJSON().intentId);
    return r.fulfill({ json: { refundId: "TEST-REFUND-T12345", claimUrl: null, test: true } });
  });
  return fake;
}

async function approvedTrip(page: Page) {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const url = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(`${url}/pay`);
  return url;
}

test("pay by QR, then get it back through PayMongo", async ({ page }) => {
  test.setTimeout(180_000);
  const paymongo = await fakePayMongo(page);
  const url = await approvedTrip(page);

  await expect(page.getByText("Capstone demo: the amount shown is never charged.")).toBeVisible();
  await page.getByRole("button", { name: "Show QR code" }).click();
  await expect(page.getByRole("img", { name: "QR Ph code to scan" })).toBeVisible();
  await expect(page.getByText("Test mode: do not scan this code.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Simulate payment" })).toHaveAttribute("href", "https://test.paymongo.com/simulate");
  // The code survives leaving the page, as when switching to a banking app.
  await page.reload();
  await expect(page.getByRole("img", { name: "QR Ph code to scan" })).toBeVisible();

  paymongo.paid = true;
  await expect(page.getByRole("heading", { level: 1, name: "Payment received" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Verified automatically").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/PayMongo confirmed your .* QR payment, so nobody needs to check it/)).toBeVisible();

  await page.goto(`${url}/cancel`);
  await page.getByRole("textbox").first().fill("Family emergency");
  await page.getByRole("button", { name: /request|ask|send/i }).first().click();

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/refunds");
  await page.getByRole("listitem").filter({ hasText: "Ben Lim" }).getByRole("button", { name: /^Approve/ }).click();

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/refunds");
  const row = page.getByRole("listitem").filter({ hasText: "Ben Lim" }).filter({ visible: true }).first();
  await row.getByRole("button", { name: /^Approve/ }).click();
  await row.getByRole("button", { name: /record|send/i }).click();
  await page.getByRole("button", { name: "Simulate refund" }).click();
  await expect(page.getByText(/Refund simulated for Ben Lim/)).toBeVisible();
  expect(paymongo.refunded).toEqual(["pi_test12345"]);

  await signInAs(page, EMAILS.ben);
  await page.goto(url);
  await expect(page.getByText("TEST-REFUND-T12345").filter({ visible: true }).first()).toBeVisible();
});

test("without a PayMongo key the page says so and the receipt backup still works", async ({ page }) => {
  await approvedTrip(page);
  await page.getByRole("button", { name: "Show QR code" }).click();
  await expect(page.getByText("QR payment isn't set up on this site yet.")).toBeVisible();
  await page.getByRole("button", { name: "Pay another way and upload a receipt" }).click();
  await expect(page.getByLabel("Reference number")).toBeVisible();
});
