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

test("the compare page is a quick decision view: details fold, trips can be removed, a third can be added", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/trips");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const boxes = page.locator(".compare-corner");
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await page.getByRole("link", { name: /Compare 2 trips/ }).click();
  await expect(page.getByRole("heading", { name: "Compare 2 trips" })).toBeVisible();
  const table = page.locator("table.cmp");
  await expect(table.getByText("Price per joiner")).toBeVisible();
  // Long rows are folded until asked for.
  await expect(table.getByText("Itinerary", { exact: true })).toHaveCount(0);
  await expect(table.getByRole("rowheader", { name: /^Refund policy/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Show details" }).click();
  await expect(table.getByText("Itinerary", { exact: true })).toBeVisible();
  await expect(table.getByRole("rowheader", { name: /^Refund policy/ })).toBeVisible();
  await page.getByRole("button", { name: "Hide details" }).click();
  await expect(table.getByText("Itinerary", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("compare-2.png"), fullPage: true });

  // Adding a third keeps the two picks, ticked, with Compare mode on.
  await page.getByRole("button", { name: "Add a third trip" }).click();
  await page.waitForURL(/\/trips$/);
  await expect(page.locator('.compare-corner[aria-pressed="true"]')).toHaveCount(2);
  await boxes.nth(2).click();
  await page.getByRole("link", { name: /Compare 3 trips/ }).click();
  await expect(page.getByLabel("Side by side on this screen")).toBeVisible();
  await page.screenshot({ path: info.outputPath("compare-3.png"), fullPage: true });

  // Remove works at any count: down to one trip, the page asks for another.
  await page.getByLabel("Side by side on this screen").selectOption({ index: 0 });
  await page.getByRole("button", { name: /^Remove/ }).first().click();
  await page.getByRole("button", { name: /^Remove/ }).first().click();
  await expect(page.getByRole("heading", { name: "Pick one more trip to compare" })).toBeVisible();
});
