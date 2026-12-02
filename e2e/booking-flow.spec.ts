import { expect, test } from "@playwright/test";
import { EMAILS, requestSeat, signInAs, uploadReceipt } from "./helpers";

test("request, approve, pay with a receipt, verify, confirmed", async ({ page }) => {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const bookingUrl = page.url();
  await expect(page.getByRole("heading", { name: "Waiting for the organizer" })).toBeVisible();

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/requests");
  await page.getByRole("listitem").filter({ hasText: "Ben Lim" }).getByRole("button", { name: /^Approve/ }).click();
  await expect(page.getByText(/Approved Ben Lim/)).toBeVisible();

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl + "/pay");
  await expect(page.getByRole("heading", { name: /pay and upload your receipt/i })).toBeVisible();
  await uploadReceipt(page);

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/receipts");
  const receipt = page.getByRole("listitem").filter({ hasText: "Ben Lim" });
  await expect(receipt).toBeVisible();
  await receipt.getByRole("button", { name: /^Verify/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Ben Lim" })).toHaveCount(0);

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl);
  await expect(page.getByRole("heading", { name: "Booking progress" })).toBeVisible();
  await expect(page.getByText("Confirmed and fully paid. Nothing to do until the trip.")).toBeVisible();
  await expect(page.getByText("Fully paid", { exact: true })).toBeVisible();
});
