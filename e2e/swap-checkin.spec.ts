import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("joiner change and check-in", async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  const noSideScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 360, height: 780 });

  // Traveler asks to change a joiner.
  await signInAs(page, EMAILS.ana);
  await page.goto("/bookings/bk_103");
  await page.getByRole("button", { name: "Someone else going instead?" }).click();
  const swap = page.getByRole("dialog");
  await swap.getByLabel("Who can't go?").selectOption("1");
  await swap.getByLabel("New joiner's full name").fill("Leo Tan");
  await swap.getByLabel("New joiner's birth date").fill("1999-02-03");
  await swap.getByRole("button", { name: "Ask the organizer" }).click();
  await expect(page.getByText(/Waiting for .* to approve: Mark Reyes to Leo Tan/)).toBeVisible();
  await noSideScroll();

  // Organizer approves it.
  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer/departures/pk_siargao");
  await page.getByRole("button", { name: "Approve change" }).click();
  await expect(page.getByRole("button", { name: "Approve change" })).toHaveCount(0);
  await noSideScroll();
  await shot("departure");

  // Check-in on the passenger list, on a phone.
  await page.goto("/organizer/departures/pk_siargao/manifest");
  const passengers = page.getByRole("list", { name: "Passengers" });
  await expect(passengers.getByText("Leo Tan", { exact: true })).toBeVisible();
  await expect(passengers.getByRole("link", { name: /Emergency/ }).first()).toBeInViewport();
  await page.getByRole("checkbox", { name: "Leo Tan is present" }).check();
  await expect(page.getByText("1 present")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Leo Tan is present" })).toBeChecked();
  await noSideScroll();
  await shot("checkin");
});
