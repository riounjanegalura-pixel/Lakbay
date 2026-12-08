import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a confirmed traveler of a suspended organizer can leave with a full refund", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/organizers");
  const dialog = page.getByRole("dialog");
  await page.getByRole("main").getByRole("button", { name: "Suspend Bundok at Bayan" }).click();
  await dialog.getByLabel("Reason").fill("Complaints to check.");
  await dialog.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(dialog).toBeHidden();

  await signInAs(page, EMAILS.ben);
  await page.goto("/bookings");
  await page.getByRole("main").getByRole("link", { name: /Sagada/ }).first().click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Bundok at Bayan is suspended" })).toBeVisible();
  await expect(main.getByText("Nothing to do until the trip").filter({ visible: true })).toHaveCount(0);
  await page.screenshot({ path: "test-results/suspended-booking.png", fullPage: true });
  await main.getByRole("button", { name: "Cancel and get a full refund" }).click();
  await dialog.getByRole("button", { name: "Yes, cancel my booking" }).click();
  await expect(main.getByRole("heading", { name: "Bundok at Bayan is suspended" })).toBeHidden();
});

test("trips can be posted as international and filtered", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/trips?type=international");
  const main = page.getByRole("main");
  await expect(main.getByRole("complementary").getByLabel("Domestic or international")).toHaveValue("international");
  await expect(main.getByRole("link", { name: /Sagada/ })).toHaveCount(0);
  await main.getByRole("complementary").getByLabel("Domestic or international").selectOption("domestic");
  await expect(main.getByRole("link", { name: /Sagada/ }).first()).toBeVisible();

  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/packages");
  await page.getByRole("main").getByRole("button", { name: /new package/i }).first().click();
  await page.getByLabel("Trip type").selectOption("international");
  await expect(page.getByText("City, then country.")).toBeVisible();
});
