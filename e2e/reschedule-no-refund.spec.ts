import { expect, test } from "@playwright/test";
import { dateIn, EMAILS, requestSeat, signInAs, slotsLeft, payByQr, openRecord } from "./helpers";

test("non-refundable trip moved: declining the new dates still refunds everything and frees the seat", async ({ page }) => {
  test.setTimeout(120_000);
  // Batanes is the seeded non-refundable package (Liza). Client rule: declining new dates refunds anyway.
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Batanes/i);
  const bookingUrl = page.url();
  await page.goto(bookingUrl + "/pay");
  await payByQr(page);
  await signInAs(page, EMAILS.liza);

  await page.goto("/organizer/departures");
  await openRecord(page, /Batanes/i);
  await page.getByRole("button", { name: /reschedule/i }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New start date").fill(dateIn(200));
  await dialog.getByLabel("New end date").fill(dateIn(203));
  await dialog.getByLabel("Reason for moving the trip").fill("Typhoon warning");
  await dialog.getByRole("button", { name: "Move the trip" }).click();
  await expect(dialog).toBeHidden();

  await signInAs(page, EMAILS.ben);
  const before = await slotsLeft(page, /Batanes/i);
  await page.goto(bookingUrl);
  await expect(page.getByRole("button", { name: "Accept the new dates" })).toBeVisible();
  await expect(page.getByText("Cancelling gets you back everything you paid, as cash or Lakbay credit.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel and get a full refund" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/A full refund of/)).toBeVisible();
  await sheet.getByLabel("Your GCash number for the refund").fill("09175550142");
  await sheet.getByRole("button", { name: "Cancel and get a full refund" }).click();
  await page.getByRole("button", { name: "Yes, send here" }).click();
  await expect(page.getByText("Booking cancelled", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("list", { name: "Refund steps" }).first()).toBeVisible();
  // Refunded, so the seat goes back on sale.
  expect(await slotsLeft(page, /Batanes/i)).toBe(before + 1);

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/refunds");
  await openRecord(page, "Ben Lim");
  const refund = page.getByRole("dialog").first();
  await refund.getByRole("button", { name: /^Process refund/ }).click();
  await page.getByRole("button", { name: /Record it as sent by hand/ }).click();
  await page.getByRole("dialog").last().getByLabel("Reference number").fill("GC-123");
  await page.getByRole("dialog").last().getByRole("button", { name: "Record refund sent" }).click();
  await expect(page.getByText("Recorded the refund to Ben Lim.")).toBeVisible();
});
