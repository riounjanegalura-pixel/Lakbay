import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

// An 8x8 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGN4UG6DFTEMLQkAhxFkweTonyoAAAAASUVORK5CYII=", "base64");

test("sample trips show a cover, and an organizer can add and re-order photos", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/trips");
  const covers = page.locator(".ticket-photo");
  await expect(covers.first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: info.outputPath("trips-covers.png"), fullPage: false });

  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/packages/pk_siargao");
  await expect(page.getByRole("heading", { name: "Photos (optional)" })).toBeVisible();
  await page.locator("#f-photos").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("button", { name: "Make cover" })).toHaveCount(1);
  await page.getByRole("button", { name: "Make cover" }).click();
  await expect(page.getByText("Cover", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Remove" }).first().click();
  await expect(page.getByRole("button", { name: "Make cover" })).toHaveCount(0);
});

test("the trip page shows the gallery, a single photo with no controls", async ({ page }) => {
  await page.goto("/trips/pk_siargao");
  await expect(page.getByRole("region", { name: /photos$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Next photo" })).toHaveCount(0);
});

test("a trip with several photos is a swipeable gallery with buttons", async ({ page }) => {
  await page.goto("/trips/pk_siargao");
  await expect(page.getByRole("region", { name: /photos$/ })).toBeVisible();
  // Give the trip three photos in the saved data, then reload.
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem("tripmate.db.v1")!);
    const pkg = raw.packages.find((p: { id: string }) => p.id === "pk_siargao");
    pkg.content.photos = [pkg.content.photos[0], pkg.content.photos[0], pkg.content.photos[0]];
    localStorage.setItem("tripmate.db.v1", JSON.stringify(raw));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Next photo" })).toBeVisible();
  await page.getByRole("button", { name: "Next photo" }).click();
  await expect(page.getByRole("img", { name: /photo 2 of 3/ })).toBeVisible();
});
