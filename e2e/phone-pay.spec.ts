import { expect, test } from "@playwright/test";
import { approveRequest, EMAILS, requestSeat, signInAs, uploadReceipt } from "./helpers";

// The tab bar hides while a text field is focused; one tap on Send must still send.
test("on a phone, one tap sends the receipt right after typing the reference number", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const booking = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(booking + "/pay");
  await uploadReceipt(page);
  await expect(page.getByText("Receipt sent")).toBeVisible();
});
