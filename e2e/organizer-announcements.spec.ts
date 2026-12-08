import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("posting an announcement on a phone shows the confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/announcements");
  const main = page.getByRole("main");
  await expect(main.getByText(/Notifies 2 people with a confirmed booking/)).toBeVisible();
  await main.getByLabel("Title").fill("Bring a jacket");
  await main.getByLabel("Message").fill("Mornings are cold at the falls.");
  await main.getByRole("button", { name: "Post and notify 2 people" }).click();
  await expect(main.getByText(/2 people who booked were notified/).filter({ visible: true }).first()).toBeInViewport();
  await page.screenshot({ path: "test-results/announcements-phone.png" });
});
