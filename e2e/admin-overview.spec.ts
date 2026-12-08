import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("the admin overview covers payouts and leads with what is waiting", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin");
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Review 1 listing" })).toBeVisible();
  // Nothing is releasable in the sample data, so payouts sit in the quiet line.
  await expect(main.getByText(/payouts to release: nothing waiting/)).toBeVisible();
  await page.screenshot({ path: "test-results/admin-overview-phone.png", fullPage: true });
});
