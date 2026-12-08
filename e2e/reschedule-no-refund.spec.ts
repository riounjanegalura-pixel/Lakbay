import { expect, test } from "@playwright/test";
import { approveRequest, dateIn, EMAILS, requestSeat, signInAs, slotsLeft, uploadReceipt, verifyReceipt } from "./helpers";

test("non-refundable trip moved: declining the new dates still refunds everything and frees the seat", async ({ page }) => {
  // Eight sign-ins long: near the 30 second default on a slow machine.
  test.setTimeout(120_000);
  // Batanes is the seeded non-refundable package (Liza). Client rule: declining new dates refunds anyway.
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Batanes/i);
  const bookingUrl = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl + "/pay");
  await uploadReceipt(page);
  await verifyReceipt(page);
  await signInAs(page, EMAILS.liza);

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
  await expect(page.getByText("Cancelling gets you back everything you paid.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel and get a full refund" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/goes to Lakbay to approve/)).toBeVisible();
  await sheet.getByRole("button", { name: "Cancel and get a full refund" }).click();
  await expect(page.getByText("Booking cancelled", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("list", { name: "Refund steps" }).first()).toBeVisible();
  // Refunded, so the seat goes back on sale.
  expect(await slotsLeft(page, /Batanes/i)).toBe(before + 1);

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/refunds");
  const refund = page.getByRole("listitem").filter({ hasText: "Ben Lim" }).first();
  await refund.getByRole("button", { name: /^Approve/ }).click();
  await refund.getByRole("button", { name: /^Record refund sent/ }).click();
  await page.getByRole("dialog").getByLabel("Reference number").fill("GC-123");
  await page.getByRole("dialog").getByRole("button", { name: "Record refund sent" }).click();
  await expect(page.getByText("Recorded the refund to Ben Lim.")).toBeVisible();
});
