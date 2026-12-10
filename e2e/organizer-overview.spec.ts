import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("the organizer overview lists an unanswered message as waiting, within a phone's first screen", async ({ page }) => {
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
  await page.goto("/organizer");
  const tile = page.getByRole("main").getByRole("link", { name: /Unanswered messages 1/ });
  await expect(tile).toBeInViewport();
  await expect(page.getByRole("link", { name: "Answer 1 message" })).toBeVisible();
  // Panel mode is hidden until its secret is typed.
  await expect(page.getByRole("button", { name: "Panel mode" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/overview-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("heading", { name: "Seats filled" })).toBeVisible();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
  await page.screenshot({ path: "test-results/overview-desktop.png", fullPage: true });
});
