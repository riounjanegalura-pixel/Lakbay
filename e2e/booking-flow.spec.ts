import { expect, test } from "@playwright/test";
import { EMAILS, requestSeat, signInAs, uploadReceipt, verifyReceipt, openRecord } from "./helpers";

test("request, approve, pay with a receipt, verify, confirmed", async ({ page }) => {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const bookingUrl = page.url();
  await expect(page.getByRole("heading", { name: "Waiting for the organizer" })).toBeVisible();

  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/requests");
  await openRecord(page, "Ben Lim");
  await page.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
  await expect(page.getByText(/Approved Ben Lim/)).toBeVisible();

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl + "/pay");
  await expect(page.getByRole("heading", { name: /pay for your trip/i })).toBeVisible();
  await uploadReceipt(page);

  await verifyReceipt(page);

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl);
  await expect(page.getByRole("heading", { name: "Booking progress" })).toBeVisible();
  await expect(page.getByText("Confirmed and fully paid. Nothing to do until the trip.")).toBeVisible();
  await expect(page.getByText("Fully paid", { exact: true })).toBeVisible();
});
