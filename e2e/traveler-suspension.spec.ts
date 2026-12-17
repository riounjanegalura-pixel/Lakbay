import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("an admin suspends a traveler, who then can't book, and lifts it again", async ({ page }) => {
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/users");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Suspend Ben Lim" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Fake payments.");
  await dialog.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(main.locator("tbody tr").filter({ hasText: "Ben Lim" }).getByText("Suspended", { exact: true })).toBeVisible();

  await signInAs(page, EMAILS.ben);
  await page.goto("/trips");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByRole("link", { name: /book this trip/i }).first().click();
  await expect(page.getByRole("heading", { name: "Your account is suspended" })).toBeVisible();
  await page.screenshot({ path: "test-results/traveler-suspended.png" });

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/users");
  await page.getByRole("main").getByRole("button", { name: "Lift suspension Ben Lim" }).click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Cleared.");
  await page.getByRole("dialog").getByRole("button", { name: "Lift suspension" }).click();
  await expect(page.getByRole("main").locator("tbody tr").filter({ hasText: "Ben Lim" }).getByText("Suspended", { exact: true })).toBeHidden();
});
