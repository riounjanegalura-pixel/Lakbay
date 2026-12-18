import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler's notifications are a table that flags what still needs paying", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/notifications");
  const table = page.getByRole("table", { name: "Notifications" });
  expect(await table.locator("tbody tr").count()).toBeLessThanOrEqual(10);
  await expect(table.getByRole("button", { name: /Pay within 24 hours.*Payment needed/ })).toBeVisible();
  // The client asked for the bell at the top as well as in the tab bar.
  await expect(page.getByRole("banner").getByRole("button", { name: /^Notifications/ })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Notifications/ })).toBeVisible();
  await page.screenshot({ path: "test-results/notifications-phone.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/notifications-desktop.png" });
});
