import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("the organizer can inspect a cancellation while Lakbay is responsible for the refund", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/refunds");
  const main = page.getByRole("main");
  await expect(main.getByRole("navigation", { name: "refunds pages" })).toHaveCount(0);

  await signInAs(page, EMAILS.ben);
  await page.goto("/bookings");
  await page.getByRole("link", { name: /Sagada/i }).first().click();
  await page.getByRole("link", { name: /cancel|refund/i }).first().click();
  // Typing before the cancel page has replaced the booking page loses the reason.
  await expect(page.getByRole("heading", { level: 1, name: "Cancel this booking" })).toBeVisible();
  await page.getByLabel(/Your GCash number/).fill("09175550142");
  await page.getByRole("textbox", { name: "Reason (optional)" }).fill("Family emergency");
  await page.getByRole("button", { name: /refund/i }).last().click();
  await page.getByRole("button", { name: "Yes, send here" }).click();
  // The request must be saved before switching accounts.
  await expect(page).not.toHaveURL(/\/cancel/);

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/refunds");
  await page.screenshot({ path: "test-results/refunds-phone.png", fullPage: true });
  await main.getByRole("button", { name: /^View Ben.*refund/ }).click();
  await expect(page.getByRole("dialog").getByText("Lakbay still holds this money and sends it.")).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("button", { name: /Approve refund|Record refund sent/ })).toHaveCount(0);
});
