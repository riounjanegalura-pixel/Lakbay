import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler sees the wallet page, empty at first, on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Lakbay credit", exact: true })).toBeVisible();
  await expect(page.getByText("No Lakbay credit")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
