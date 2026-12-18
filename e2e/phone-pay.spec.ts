import { expect, test } from "@playwright/test";
import { EMAILS, requestSeat, signInAs, payByQr } from "./helpers";

test("on a phone, QR payment confirms the booking", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const booking = page.url();
  await page.goto(booking + "/pay");
  await payByQr(page);
  await page.goto(booking);
  await expect(page.getByText("Fully paid", { exact: true })).toBeVisible();
});
