import { expect, test } from "@playwright/test";
import { EMAILS, approveRequest, requestSeat, signInAs, uploadReceipt, verifyReceipt } from "./helpers";

test("the refund page leads with what you get back and says the seat stays booked", async ({ page }) => {
  test.setTimeout(180_000);
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const url = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(`${url}/pay`);
  await uploadReceipt(page);
  await verifyReceipt(page);
  await signInAs(page, EMAILS.ben);
  await page.goto(`${url}/cancel`);
  await expect(page.getByRole("heading", { level: 1, name: "Ask for a refund" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /You get back .* of the .* you paid/ })).toBeVisible();
  await expect(page.getByText("Your seat stays booked until the organizer decides.")).toBeVisible();
  await expect(page.getByText("Nothing to do until the trip")).toHaveCount(0);
});
