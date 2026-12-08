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
  // The demo bar keeps its button names while showing only an icon on a narrow phone.
  const demo = page.getByRole("button", { name: "Demo controls" });
  const tour = page.getByRole("button", { name: "QA tour" });
  await expect(demo).toBeVisible();
  expect((await demo.boundingBox())!.x + (await demo.boundingBox())!.width).toBeLessThanOrEqual(360);
  await expect(tour).toBeVisible();
  await page.screenshot({ path: "test-results/overview-phone.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: "test-results/overview-desktop.png" });
});
