import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler finds Lakbay credit in the desktop sidebar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/trips");
  await page.getByRole("link", { name: "Lakbay credit", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Lakbay credit", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/nav-traveler-desktop.png" });
});

test("an admin finds Audit log under More on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin");
  await page.getByRole("button", { name: /^More/ }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: /^Audit log/ })).toBeVisible();
  await page.screenshot({ path: "test-results/nav-admin-phone.png" });
});
