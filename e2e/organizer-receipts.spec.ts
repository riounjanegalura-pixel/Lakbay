import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("checked receipts stay visible with their outcome and open the trip", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/receipts");
  const list = page.getByRole("main").getByRole("list", { name: "Recently checked" });
  await expect(list.getByText("Sent back")).toBeVisible();
  await expect(list.getByText("The amount on the receipt does not match the down payment.")).toBeVisible();
  await page.screenshot({ path: "test-results/receipts-phone.png", fullPage: true });
  await list.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/organizer\/departures\//);
});
