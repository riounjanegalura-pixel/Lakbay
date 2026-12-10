import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a dispute reaches the organizer, links to the departure and takes one reply", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ben);
  await page.goto("/bookings");
  await page.getByRole("link", { name: /Sagada/i }).first().click();
  await page.getByRole("button", { name: /Report a problem with this booking/ }).click();
  await page.getByLabel("What happened?").fill("The meeting point changed and nobody told us.");
  await page.getByRole("dialog").getByRole("button", { name: /send/i }).click();
  await expect(page.getByText("Report sent")).toBeVisible();

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/disputes");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /dispute to reply/ }).click();
  await expect(main.getByRole("link", { name: "See the departure" })).toBeVisible();
  await page.screenshot({ path: "test-results/disputes-phone.png", fullPage: true });
  await main.getByRole("textbox").fill("We posted the new meeting point in the group chat on Monday.");
  await main.getByRole("button", { name: /Send your reply/ }).click();
  await expect(main.getByText("Reply sent")).toBeVisible();
});
