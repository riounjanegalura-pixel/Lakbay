import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("the admin sees a listing's photos, and whose live trip they are removing", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/listings");
  const main = page.getByRole("main");
  await main.getByRole("table", { name: "Listings to review" }).getByRole("button", { name: /^Review / }).first().click();
  await expect(main.getByRole("img", { name: "Trip photo 1" }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  const live = main.getByRole("region", { name: /Published trips/ });
  const first = live.locator("tbody tr").first();
  await expect(first.getByText("Tabing Dagat Trips")).toBeVisible();
  await expect(first).toContainText("Moalboal");
  await first.getByRole("button", { name: /^Remove/ }).click();
  await expect(page.getByRole("dialog").getByText("3 live bookings are cancelled")).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/admin-remove-dialog.png" });
  await page.getByRole("dialog").getByRole("button", { name: "Go back" }).click();
  // Mid-exit the sheet must keep its column layout.
  await expect(page.locator("dialog.sheet").filter({ hasText: "Remove this trip" })).toHaveCSS("flex-direction", "column");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.screenshot({ path: "test-results/admin-listings-phone.png", fullPage: true });
});
