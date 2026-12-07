import { expect, test } from "@playwright/test";

const SECTIONS = [
  "How booking works",
  "Paying",
  "The 24-hour holds",
  "Cancelling and refunds",
  "Date changes",
  "Minimum joiners",
  "Reminders",
  "Reviews",
  "Reporting a problem",
  "Your account in this demo",
];

test("help on a phone: the contents list folds, every link jumps to its section, nothing scrolls sideways", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/help");
  const toc = page.getByRole("navigation", { name: "On this page" });
  const summary = toc.locator("summary");
  await expect(summary).toBeVisible();
  await expect(toc.getByRole("link", { name: "Reminders" })).toBeHidden();
  await page.screenshot({ path: info.outputPath("help-phone.png"), fullPage: true });
  await summary.click();
  for (const title of SECTIONS) {
    await toc.getByRole("link", { name: title, exact: true }).click();
    await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("help on desktop: the side list is always open and the refund rules are lists", async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/help");
  const toc = page.getByRole("navigation", { name: "On this page" });
  await expect(toc.getByRole("link")).toHaveCount(SECTIONS.length);
  await expect(toc.getByRole("link", { name: "Reminders" })).toBeVisible();
  const refunds = page.getByRole("region", { name: "Cancelling and refunds" });
  await expect(refunds.getByRole("listitem").first()).toBeVisible();
  await page.screenshot({ path: info.outputPath("help-desktop.png"), fullPage: true });
});
