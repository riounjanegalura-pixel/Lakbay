import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("opening a traveler's question marks what is new", async ({ page }) => {
  test.setTimeout(120_000);
  await signInAs(page, EMAILS.ben);
  await page.goto("/trips");
  await page.getByRole("link", { name: /Siargao/i }).first().click();
  await page.getByRole("button", { name: "Ask the organizer" }).click();
  await page.getByLabel("Your question").fill("Is lunch included?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Question sent")).toBeVisible();

  await signInAs(page, EMAILS.marco);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/organizer/messages");
  const main = page.getByRole("main");
  await page.screenshot({ path: "test-results/org-messages-list.png" });
  await main.getByRole("link", { name: /Ben Lim/ }).click();
  const log = main.getByRole("log", { name: "Conversation with Ben Lim" });
  await expect(log.getByText("New messages", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/org-messages-open.png" });
});
