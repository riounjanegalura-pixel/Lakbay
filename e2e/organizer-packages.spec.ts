import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("drafts sit first, and pressing New package twice makes only one", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  for (let i = 0; i < 2; i++) {
    await page.goto("/organizer/packages");
    await page.getByRole("button", { name: "New package" }).click();
    await page.waitForURL(/new=1/);
  }
  await page.goto("/organizer/packages");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Untitled package" })).toHaveCount(1);
  // Bohol is in review, plus the one new draft.
  await expect(main.getByRole("heading", { level: 2 }).first()).toHaveText(/In progress\s*2/);
  await expect(main.getByRole("heading", { name: "Untitled package" })).toBeInViewport();
  await page.screenshot({ path: "test-results/packages-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/packages-desktop.png", fullPage: true });
});
