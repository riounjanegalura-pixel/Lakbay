import { expect, test } from "@playwright/test";
import { openPanel } from "./helpers";

test("the screen tour signs in as the right person and opens each screen", async ({ page }) => {
  await page.goto("/trips");
  const stop = async (name: string) => {
    await openPanel(page, "Screens");
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  };
  await stop("Overview Four money cards");
  await expect(page).toHaveURL(/\/organizer$/);
  await expect(page.getByText("Net payouts sent after 10% platform fee")).toBeVisible();
  await stop("Pay: awaiting payment");
  await expect(page).toHaveURL(/\/bookings\/.+\/pay/);
  await stop("Travel fund wallet");
  await openPanel(page, "Screens");
  await page.getByRole("button", { name: "Make a travel fund (traveler)" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("table", { name: "Travel funds" }).locator("tbody tr")).toHaveCount(1);
  await stop("Admin Overview|Overview Queues");
});
