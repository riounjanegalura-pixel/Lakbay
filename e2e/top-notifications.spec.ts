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
