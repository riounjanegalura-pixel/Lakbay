import { expect, test } from "@playwright/test";
import { EMAILS, requestSeat, signInAs, payByQr } from "./helpers";

test("book, pay by QR and confirm automatically", async ({ page }) => {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const bookingUrl = page.url();
  await expect(page.getByText("Awaiting payment", { exact: true }).first()).toBeVisible();
  await page.goto(bookingUrl + "/pay");
  await expect(page.getByRole("heading", { name: /pay for your trip/i })).toBeVisible();
  await payByQr(page);

  await signInAs(page, EMAILS.ben);
  await page.goto(bookingUrl);
  await expect(page.getByRole("heading", { name: "Booking progress" })).toBeVisible();
  await expect(page.getByText("Confirmed and fully paid. Nothing to do until the trip.")).toBeVisible();
  await expect(page.getByText("Fully paid", { exact: true })).toBeVisible();
});
