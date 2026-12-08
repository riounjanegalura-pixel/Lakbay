import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("admin sees charts and the audit log; organizer sees charts", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAs(page, EMAILS.admin);
  await page.goto("/admin");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: "Verified payments, last 6 months" }).filter({ visible: true })).toBeVisible();
  await page.screenshot({ path: "test-results/admin-charts.png", fullPage: true });
  await page.goto("/admin/audit");
  await expect(main.getByRole("heading", { name: "Audit log" }).filter({ visible: true })).toBeVisible();
  await main.getByLabel("Search the log").fill("Request sent");
  await expect(main.getByRole("listitem").filter({ hasText: "Request sent" }).first()).toBeVisible();
  await page.screenshot({ path: "test-results/admin-audit.png" });

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer");
  await expect(main.getByRole("heading", { name: "Bookings by status" }).filter({ visible: true })).toBeVisible();
});

test("a booking shows its progress first, then the ticket beside the next step", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAs(page, EMAILS.ben);
  await page.goto("/bookings");
  await page.getByRole("main").getByRole("link", { name: /Sagada/ }).first().click();
  const ticket = page.locator(".ticket").filter({ visible: true }).first();
  const step = page.getByRole("main").getByRole("heading", { name: /Leaves in/ }).filter({ visible: true });
  await expect(step).toBeVisible();
  const [t, s] = [await ticket.boundingBox(), await step.boundingBox()];
  expect(s!.x).toBeGreaterThan(t!.x + t!.width);
  await page.screenshot({ path: "test-results/booking-split.png" });
});
