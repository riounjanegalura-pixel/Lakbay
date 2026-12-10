import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("on a phone a request row opens full screen with Approve in reach", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/requests");
  const table = page.getByRole("table", { name: "Booking requests" });
  await expect(table.locator("tbody tr")).not.toHaveCount(0);
  expect(await table.locator("tbody tr").count()).toBeLessThanOrEqual(10);
  await expect(page.getByRole("navigation", { name: "requests pages" })).toHaveCount(0);
  await table.locator("tbody tr").filter({ hasText: "Ana Reyes" }).getByRole("button", { name: /Ana Reyes/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Ana Reyes's request" });
  const approve = dialog.getByRole("button", { name: "Approve Ana Reyes" });
  await expect(approve).toBeInViewport();
  await page.screenshot({ path: "test-results/requests-phone.png" });
  await approve.click();
  await expect(page.getByText("Their 24-hour clock to pay has started")).toBeVisible();
});
