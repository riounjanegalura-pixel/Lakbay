import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("departures say how soon each leaves, and empty ones offer no passenger list", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/departures");
  const main = page.getByRole("main");
  const moalboal = main.getByRole("listitem").filter({ hasText: "Moalboal" });
  await expect(moalboal.getByText(/Leaves in \d+ days/)).toBeVisible();
  await expect(moalboal.getByRole("link", { name: /Passenger list/ })).toBeVisible();
  const coron = main.getByRole("listitem").filter({ hasText: "Coron" });
  await expect(coron.getByText("No bookings yet")).toBeVisible();
  await expect(coron.getByRole("link", { name: /Passenger list/ })).toHaveCount(0);
  await page.screenshot({ path: "test-results/departures-phone.png", fullPage: true });
});

test("on one departure the chat box stays in its section and Reschedule appears once", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/departures/pk_siargao");
  const main = page.getByRole("main");
  await expect(main.getByText(/Leaves in \d+ days/)).toBeVisible();
  await expect(main.getByRole("button", { name: /reschedule/i })).toHaveCount(1);
  await expect(main.locator("form.composer")).toHaveCSS("position", "static");
  await page.screenshot({ path: "test-results/departure-phone.png", fullPage: true });
});
