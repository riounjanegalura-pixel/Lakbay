import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a joiner's refund request shows first for the organizer, and approving it passes it to Lakbay", async ({ page }) => {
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
  await expect(page.getByRole("heading", { level: 1, name: "Ask for a refund" })).toBeVisible();
  await page.getByRole("textbox", { name: "Why are you cancelling?" }).fill("Family emergency");
  await page.getByRole("button", { name: /refund/i }).last().click();
  // The request must be saved before switching accounts.
  await expect(page).not.toHaveURL(/\/cancel/);

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/refunds");
  await page.screenshot({ path: "test-results/refunds-phone.png", fullPage: true });
  await main.getByRole("button", { name: /^Open Ben.*refund to decide/ }).click();
  await main.getByRole("button", { name: /^Approve refund/ }).click();
  await expect(main.getByRole("dialog").getByText("Waiting for Lakbay", { exact: true }).first()).toBeVisible();
  await expect(main.getByRole("button", { name: /^Approve refund/ })).toHaveCount(0);
});
