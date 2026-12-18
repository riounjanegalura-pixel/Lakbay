import { expect, test } from "@playwright/test";
import { EMAILS, requestJoinerChange, signInAs } from "./helpers";

for (const who of ["marco", "admin"] as const) {
  test(`the count badges sit in the middle of their sidebar rows (${who})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    if (who === "marco") await requestJoinerChange(page);
    await signInAs(page, EMAILS[who]);
    const badges = page.locator('.app-sidebar [data-sidebar="menu-badge"]');
    await expect(badges.first()).toBeVisible();
    for (const badge of await badges.all()) {
      const sizes = await badge.evaluate((el) => {
        const mid = (e: Element) => e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2;
        const row = el.parentElement!.querySelector('[data-sidebar="menu-button"]')!;
        return { off: mid(el) - mid(row), row: row.getBoundingClientRect().height, badge: el.getBoundingClientRect().height };
      });
      expect(Math.abs(sizes.off), JSON.stringify(sizes)).toBeLessThanOrEqual(1);
    }
  });
}
