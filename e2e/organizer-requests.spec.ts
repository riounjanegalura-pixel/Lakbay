import { expect, test } from "@playwright/test";
import { EMAILS, requestJoinerChange, signInAs } from "./helpers";

test("on a phone the organizer reviews and approves a joiner change", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await requestJoinerChange(page);
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/requests");
  const table = page.getByRole("table", { name: "Joiner requests" });
  const row = table.locator("tbody tr").filter({ hasText: "Ana Reyes" });
  await row.getByRole("button").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Leo Tan/).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Approve change" }).click();
  await expect(row).toHaveCount(0);
});
