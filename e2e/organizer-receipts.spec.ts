import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("checked receipts stay in the table with their outcome and open the trip", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/receipts");
  await page.getByRole("combobox", { name: "Status" }).selectOption("Sent back");
  const row = page.getByRole("table", { name: "Receipts" }).locator("tbody tr").first();
  await expect(row.getByText("Sent back")).toBeVisible();
  await row.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("The amount on the receipt does not match the down payment.")).toBeVisible();
  await page.screenshot({ path: "test-results/receipts-phone.png" });
  await dialog.getByRole("link", { name: "Open the trip" }).click();
  await expect(page).toHaveURL(/\/organizer\/departures\//);
});
