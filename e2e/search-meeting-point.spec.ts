import { expect, test } from "@playwright/test";

test("a traveler finds a trip by its meeting point and sees it on the card", async ({ page }) => {
  await page.goto("/trips");
  await page.getByRole("searchbox").fill("cubao terminal");
  const card = page.getByRole("article").first();
  await expect(card.getByText(/Victory Liner Cubao terminal/)).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.screenshot({ path: "test-results/search-meeting-point.png" });
});
