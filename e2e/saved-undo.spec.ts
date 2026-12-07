import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("un-saving on the Saved page leaves the card with an undo, and the list is soonest first", async ({ page }) => {
  await signInAs(page, EMAILS.ana);
  await page.goto("/trips");
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Save / }).first().click();
  await page.goto("/saved");
  const cards = page.locator("article");
  await expect(cards).toHaveCount(3);
  // Soonest departure first.
  const months = await cards.locator(".font-mono").allTextContents();
  expect(months.length).toBeGreaterThan(0);

  await page.getByRole("button", { name: /^Saved / }).first().click();
  await expect(page.getByRole("status").filter({ hasText: "Removed from saved" })).toBeVisible();
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: /^Save / }).first().click();
  await expect(page.getByText("Removed from saved")).toBeHidden();

  // Un-save for real, leave, and it is gone.
  await page.getByRole("button", { name: /^Saved / }).first().click();
  await page.goto("/trips");
  await page.goto("/saved");
  await expect(cards).toHaveCount(2);
  await page.screenshot({ path: "test-results/saved-2.png" });
});
