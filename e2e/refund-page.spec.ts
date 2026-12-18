import { expect, test } from "@playwright/test";
import { EMAILS, requestSeat, signInAs, payByQr } from "./helpers";

test("the refund page leads with what you get back and says the seat opens again", async ({ page }) => {
  test.setTimeout(180_000);
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const url = page.url();
  await page.goto(`${url}/pay`);
  await payByQr(page);
  await signInAs(page, EMAILS.ben);
  await page.goto(`${url}/cancel`);
  await expect(page.getByRole("heading", { level: 1, name: "Cancel this booking" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /You get .* back by GCash for the .* you paid/ })).toBeVisible();
  await expect(page.getByText(/seats? open/)).toBeVisible();
  await expect(page.getByText("Nothing to do until the trip")).toHaveCount(0);
});
