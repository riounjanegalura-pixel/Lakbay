import { expect, test } from "@playwright/test";
import { approveRequest, EMAILS, requestSeat, signInAs, slotsLeft, uploadReceipt } from "./helpers";

test("a paid traveler on a non-refundable package gives up the seat", async ({ page }) => {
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

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl);
  await expect(page.getByText("Confirmed and fully paid. Nothing to do until the trip.")).toBeVisible();
  await expect(page.getByText("Fully paid", { exact: true })).toBeVisible();
  const before = await slotsLeft(page, /Batanes/i);
  await page.goto(bookingUrl);
  await page.getByRole("link", { name: /give up your seat/i }).click();
  await expect(page.getByText(/does not come back/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Give up my seat" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/you owe nothing more/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Give up my seat" }).click();

  await page.goto(bookingUrl);
  await expect(page.getByRole("heading", { name: "You gave up your seat" })).toBeVisible();
  await expect(page.getByText(/not refunded/i).first()).toBeVisible();
  await expect(page.getByText(/refund request|refund approved/i)).toHaveCount(0);
  // Paid and not refunded, so the seat is not offered to anyone else.
  expect(await slotsLeft(page, /Batanes/i)).toBe(before);
});
