import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("on a phone the next request can be approved without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/requests");
  const approve = page.getByRole("main").getByRole("button", { name: "Approve Ana Reyes" });
  await expect(approve).toBeVisible();
  const bar = await page.getByRole("link", { name: "Overview" }).filter({ visible: true }).boundingBox();
  const box = (await approve.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar!.y);
  await page.screenshot({ path: "test-results/requests-phone.png" });
});
