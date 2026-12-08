import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("the users list marks a suspended organizer and skips fields that do not apply", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/organizers");
  const dialog = page.getByRole("dialog");
  await page.getByRole("main").getByRole("button", { name: "Suspend Tabing Dagat Trips" }).click();
  await dialog.getByLabel("Reason").fill("Complaints to check.");
  await dialog.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/admin/users");
  const rows = page.getByRole("main").locator("tbody tr").filter({ visible: true });
  await expect(rows.filter({ hasText: "Tabing Dagat Trips" }).getByText("Suspended")).toBeVisible();
  await expect(rows.filter({ hasText: "ana@" }).locator('td[data-label="Packages"]')).toBeHidden();
  await page.screenshot({ path: "test-results/admin-users-phone.png", fullPage: true });
});
