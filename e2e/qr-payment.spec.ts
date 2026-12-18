import { expect, test, type Page } from "@playwright/test";
import { EMAILS, fakePayMongo, requestSeat, signInAs, openRecord } from "./helpers";

async function bookTrip(page: Page) {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const url = page.url();
  await page.goto(`${url}/pay`);
  return url;
}

test("pay by QR, then get it back through PayMongo", async ({ page }) => {
  test.setTimeout(180_000);
  const paymongo = await fakePayMongo(page);
  const url = await bookTrip(page);

  await page.getByRole("button", { name: "Show GCash QR code" }).click();
  await expect(page.getByRole("img", { name: "GCash QR code to scan" })).toBeVisible();
  await expect(page.getByText("Test mode: do not scan this code.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Simulate payment" })).toHaveAttribute("href", "https://test.paymongo.com/simulate");
  // The code survives leaving the page, as when switching to a banking app.
  await page.reload();
  await expect(page.getByRole("img", { name: "GCash QR code to scan" })).toBeVisible();

  paymongo.paid = true;
  await expect(page.getByRole("heading", { level: 1, name: "Payment received" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Verified automatically").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/PayMongo confirmed your .* QR payment, so nobody needs to check it/)).toBeVisible();

  await page.goto(`${url}/cancel`);
  await page.getByLabel("Reason (optional)").fill("Family emergency");
  await page.getByRole("button", { name: /Cancel and get .* refunded/ }).click();
  await expect(page).not.toHaveURL(/\/cancel$/);

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/refunds");
  await openRecord(page, "Ben Lim");
  const row = page.getByRole("dialog").first();
  await row.getByRole("button", { name: /^Process refund/ }).click();
  await page.getByRole("button", { name: "Simulate refund" }).click();
  await expect(page.getByText(/Refund simulated for Ben Lim/)).toBeVisible();
  expect(paymongo.refunded).toEqual(["pi_test12345"]);

  await signInAs(page, EMAILS.ben);
  await page.goto(url);
  await expect(page.getByText("TEST-REFUND-T12345").filter({ visible: true }).first()).toBeVisible();
});

test("without a PayMongo key the page says so and does not offer manual receipts", async ({ page }) => {
  await bookTrip(page);
  await page.getByRole("button", { name: "Show GCash QR code" }).click();
  await expect(page.getByText("QR payment isn't set up on this site yet.")).toBeVisible();
  await expect(page.getByLabel("Reference number")).toHaveCount(0);
});
