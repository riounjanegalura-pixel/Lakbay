import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("traveler saves a trip and ticks the checklist; organizer opens the passenger list", async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  const noSideScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);

  await page.goto("/trips");
  await page.getByRole("button", { name: /^save siargao/i }).first().click();
  await page.getByRole("link", { name: /saved trips/i }).click();
  await expect(page.getByRole("button", { name: /^saved siargao/i })).toBeVisible();
  await noSideScroll();
  await shot("saved");

  await page.goto("/bookings/bk_103");
  await page.getByRole("checkbox", { name: "Valid ID" }).check();
  await page.getByLabel("Add a reminder").fill("Withdraw cash");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.reload();
  await expect(page.getByText("Already included, no need to bring or pay")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Valid ID" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Withdraw cash" })).toBeVisible();
  await noSideScroll();
  await shot("checklist");

  await page.goto("/trips/pk_siargao");
  await expect(page.getByText("Call time 9:00 AM, day 1")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Budget per joiner" })).toBeVisible();
  await noSideScroll();
  await shot("trip");

  await signInAs(page, EMAILS.marco);
  await page.goto("/organizer");
  await expect(page.getByRole("heading", { name: "Money" })).toBeVisible();
  await noSideScroll();
  await shot("overview-phone");

  await page.setViewportSize({ width: 1280, height: 900 });
  await shot("overview");
  // The money summary sits at the top, above the queues.
  const headings = await page.getByRole("heading", { level: 2 }).allInnerTexts();
  expect(headings[0]).toBe("Money");
  await page.goto("/organizer/departures");
  await shot("departures");
  await page.goto("/organizer/departures/pk_siargao/manifest");
  await expect(page.getByRole("rowheader", { name: /mark reyes/i })).toBeVisible();
  await shot("manifest");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^passenger-list-.*\.csv$/);
  const csv = await readFile(await file.path(), "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff); // so Excel reads ñ correctly
  expect(csv).toContain("Mark Reyes");

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("button", { name: "Print" })).toBeHidden();
  await expect(page.getByRole("rowheader", { name: /mark reyes/i })).toBeVisible();
  await shot("manifest-print");
  await page.pdf({ path: info.outputPath("manifest.pdf"), preferCSSPageSize: true });
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 360, height: 780 });
  await noSideScroll();
  await shot("manifest-phone");
});
