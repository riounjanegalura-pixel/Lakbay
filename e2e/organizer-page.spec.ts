import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("an organizer page shows trips, and none once the organizer is suspended", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/organizers/u_org3");
  await expect(page.getByText("New on Lakbay: no reviews or completed trips yet.")).toBeVisible();

  await page.goto("/organizers/u_org1");
  await expect(page.getByText("Lakbay checked their documents.")).toBeVisible();
  await expect(page.getByText("Have a question? Open a trip and choose Ask the organizer.")).toBeVisible();
  // The cards no longer repeat the organizer's name.
  await expect(page.getByRole("main").getByRole("link", { name: "Tabing Dagat Trips" })).toHaveCount(0);
  // The first trip is within the first screen.
  await expect(page.getByRole("heading", { name: "Upcoming trips", level: 2 })).toBeInViewport();
  await page.screenshot({ path: "test-results/organizer-phone.png" });

  await page.setViewportSize({ width: 1280, height: 800 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/organizers");
  await page.getByRole("listitem").filter({ hasText: "Tabing Dagat Trips" }).getByRole("button", { name: "Suspend" }).click();
  await page.getByRole("dialog").getByLabel("Reason").fill("Testing");
  await page.getByRole("dialog").getByRole("button", { name: "Suspend" }).click();
  await page.goto("/organizers/u_org1");
  await expect(page.getByText("This organizer is suspended")).toBeVisible();
  await expect(page.getByText("Verified organizer")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Upcoming trips" })).toHaveCount(0);
  await expect(page.getByText("Testing")).toHaveCount(0);
  await expect(page.getByText(/New on Lakbay/)).toHaveCount(0);
  await page.screenshot({ path: "test-results/organizer-suspended.png" });
});
