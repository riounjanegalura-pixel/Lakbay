import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a reply shows as unread in Messages, and opening it lands on the newest message", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ben);
  await page.goto("/trips");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByRole("button", { name: "Ask the organizer" }).click();
  await page.getByLabel("Your question").fill("Is there parking at the meeting point?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Question sent")).toBeVisible();

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/messages");
  await page.getByRole("link", { name: /parking/ }).click();
  for (const text of ["Yes, beside the terminal.", "Please arrive by 9 PM.", "Bring a jacket.", "The last one to read."]) {
    await page.getByPlaceholder("Write a message").fill(text);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("log").getByText(text)).toBeVisible();
  }

  await signInAs(page, EMAILS.ben);
  await page.goto("/messages");
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.getByRole("link", { name: /Messages ?, 4 unread/ })).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Bundok at Bayan" });
  await expect(row.getByText("4 unread")).toBeVisible();
  await page.screenshot({ path: "test-results/messages-list.png" });

  await row.getByRole("link").click();
  await expect(page.getByText("New messages", { exact: true })).toBeVisible();
  await expect(tabs.getByRole("link", { name: /Messages ?, \d+ unread/ })).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: /Notifications ?, \d+ unread/ })).toHaveCount(0);
  await page.screenshot({ path: "test-results/messages-new.png" });

  // Nothing new on the second visit: the newest message is on screen, clear of the composer.
  await page.getByRole("link", { name: "All conversations" }).click();
  await page.getByRole("listitem").filter({ hasText: "Bundok at Bayan" }).getByRole("link").click();
  const newest = page.getByRole("log").getByText("The last one to read.");
  await expect(newest).toBeInViewport();
  const composer = page.getByPlaceholder("Write a message");
  await expect
    .poll(async () => (await composer.boundingBox())!.y - ((await newest.boundingBox())!.y + (await newest.boundingBox())!.height))
    .toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/messages-newest.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/messages-desktop.png" });
});
