import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler's notifications are grouped by day and flag what still needs paying", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/notifications");
  await expect(page.getByRole("heading", { name: /^(Today|Yesterday|Earlier)$/ }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Request approved.*Payment needed/ })).toBeVisible();
  // The tab bar is the one way in on a phone: no second bell at the top.
  await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Notifications/ })).toBeVisible();
  await page.screenshot({ path: "test-results/notifications-phone.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/notifications-desktop.png" });
});
