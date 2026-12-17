import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("booking terms: Confirm stays off until the traveler ticks the box", async ({ page }) => {
  await signInAs(page, EMAILS.ben);
  await page.goto("/trips");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByRole("link", { name: /book this trip/i }).first().click();
  await page.getByLabel(/full name|joiner 1/i).first().fill("Ben Lim");
  await page.getByRole("group", { name: "Joiner 1: birth date" }).getByRole("spinbutton", { name: "Month" }).click();
  await page.keyboard.type("04121995");
  await page.getByLabel("Contact name").fill("Lita Lim");
  await page.getByLabel("Contact phone").fill("0917 555 0142");
  await page.getByRole("button", { name: /book for 1 joiner/i }).click();
  const d = page.getByRole("dialog", { name: "Before you book" });
  await expect(d).toBeVisible();
  await expect(d.getByRole("button", { name: "Confirm booking" })).toBeDisabled();
  await d.getByRole("checkbox").check();
  await expect(d.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
});
