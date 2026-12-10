import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

for (const [who, email] of [["traveler", EMAILS.ben], ["organizer", EMAILS.liza]] as const) {
  test(`the ${who} has a notifications button at the top on a desktop and a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInAs(page, email);
    const bell = page.getByRole("banner").getByRole("button", { name: /^Notifications/ });
    for (const size of [{ width: 1280, height: 800 }, { width: 360, height: 780 }]) {
      await page.setViewportSize(size);
      await expect(bell).toBeInViewport();
    }
    await bell.click();
    await expect(page.getByRole("dialog", { name: /Notifications/ })).toBeVisible();
  });
}

test("the traveler's sidebar has Notifications at the very top, like the organizer's", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, EMAILS.ben);
  const sidebar = page.locator(".app-sidebar");
  const row = sidebar.getByRole("button", { name: /^Notifications/ });
  await expect(row).toBeVisible();
  await expect(sidebar.getByRole("link", { name: /^Notifications/ })).toHaveCount(0);
  const rowBox = (await row.boundingBox())!;
  const trips = (await sidebar.getByRole("link", { name: /^Trips/ }).boundingBox())!;
  expect(rowBox.y).toBeLessThan(trips.y);
});
