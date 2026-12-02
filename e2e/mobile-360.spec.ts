import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test.use({ viewport: { width: 360, height: 740 } });

test("key pages do not scroll sideways at 360px", async ({ page }) => {
  await signInAs(page, EMAILS.ana);
  const noOverflow = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const { sw, cw } = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }));
    expect(sw, `${path} scrollWidth ${sw} vs clientWidth ${cw}`).toBeLessThanOrEqual(cw);
  };
  await noOverflow("/");
  await noOverflow("/trips");
  await page.goto("/trips");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
  await noOverflow(new URL(page.url()).pathname);
  await noOverflow("/bookings");
});
