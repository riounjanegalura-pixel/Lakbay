import { expect, test } from "@playwright/test";
import { approveRequest, dateIn, EMAILS, requestSeat, signInAs, slotsLeft, uploadReceipt } from "./helpers";

test("non-refundable trip moved: the traveler can only accept, or cancel without a refund and the seat stays empty", async ({ page }) => {
  // Batanes is the seeded non-refundable package (Liza).
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Batanes/i);
  const bookingUrl = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl + "/pay");
  await uploadReceipt(page);
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/receipts");
  await page.getByRole("listitem").filter({ hasText: "Ben Lim" }).getByRole("button", { name: /^Verify/ }).click();

  await page.goto("/organizer/departures");
  await page.getByRole("link", { name: /Batanes/i }).first().click();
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
  await expect(page.getByText(/This package is non-refundable/)).toBeVisible();
  await expect(page.getByText(/full refund/i)).toHaveCount(0);
  await page.screenshot({ path: "test-results/moved-no-refund.png", fullPage: true });
  await page.getByRole("button", { name: "Cancel my booking" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/will not come back/)).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel my booking" }).click();
  await expect(page.getByText("Booking cancelled", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("You cancelled after the trip dates changed. Your booking's terms give no refund.")).toBeVisible();
  await page.screenshot({ path: "test-results/moved-cancelled.png", fullPage: true });
  // The seat is paid for, so it is not offered to anyone else.
  expect(await slotsLeft(page, /Batanes/i)).toBe(before);

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/departures");
  await page.getByRole("link", { name: /Batanes/i }).first().click();
  await expect(page.getByText(/Includes 1 empty seat/)).toBeVisible();
});
