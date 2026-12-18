import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler's profile links to what the tab bar lacks and checks the mobile number", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/profile");
  const links = page.getByRole("navigation", { name: "Go to" });
  await expect(links.getByRole("link")).toHaveText([/Lakbay credit/, /Saved trips/, /Help/]);

  const phone = page.getByLabel("Mobile number");
  await phone.fill("12345");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Enter a mobile number like +63 917 123 4567.")).toBeVisible();
  await expect(phone).toBeFocused();
  await page.screenshot({ path: "test-results/profile-phone-error.png" });
  await phone.fill("0917 555 0142");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/profile-desktop.png" });
});
