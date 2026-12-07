import { expect, test } from "@playwright/test";

test("Compare is a mode: boxes and tray show only while it is on, picks clear when it turns off", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/trips");
  await expect(page.locator(".compare-corner")).toHaveCount(0);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const boxes = page.locator(".compare-corner");
  await expect(boxes.first()).toBeVisible();
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await boxes.nth(2).click();
  await boxes.nth(3).click();
  await expect(page.getByRole("region", { name: "Trips to compare" })).toBeVisible();
  await expect(page.getByText("You can compare up to 3 trips").last()).toBeVisible();
  await page.screenshot({ path: info.outputPath("compare-on.png") });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator(".compare-corner")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Trips to compare" })).toHaveCount(0);
  // Turning it on again starts empty.
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator('.compare-corner[aria-pressed="true"]')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
