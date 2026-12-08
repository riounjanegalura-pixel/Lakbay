import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("saving the business profile on a phone shows the confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/settings");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("main").getByText("Profile saved.").filter({ visible: true }).first()).toBeInViewport();
});

test("an unverified organizer sees verification first on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, "rico@example.test");
  await page.goto("/organizer/settings");
  await expect(page.getByRole("heading", { name: "Verification" })).toBeInViewport();
  await page.screenshot({ path: "test-results/settings-unverified.png" });
});
