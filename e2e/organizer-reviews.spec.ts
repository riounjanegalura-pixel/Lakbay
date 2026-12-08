import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

// The sample data has no finished trips, so two reviews are put straight into it.
test("on a phone the first review is on the first screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem("tripmate.db.v1")!);
    const at = new Date().toISOString();
    db.reviews.push(
      { id: "rv_a", bookingId: "bk_a", packageId: "pk_siargao", travelerId: "u_ana", rating: 5, text: "Smooth transfers and a kind guide.", createdAt: at },
      { id: "rv_b", bookingId: "bk_b", packageId: "pk_siargao", travelerId: "u_ben", rating: 2, text: "The boat left an hour late.", createdAt: at },
    );
    localStorage.setItem("tripmate.db.v1", JSON.stringify(db));
  });
  await page.goto("/organizer/reviews");
  await page.screenshot({ path: "test-results/reviews-phone.png", fullPage: true });
  const text = (await page.getByRole("main").getByText("Smooth transfers and a kind guide.").boundingBox())!;
  const bar = (await page.getByRole("link", { name: "Overview" }).filter({ visible: true }).boundingBox())!;
  expect(text.y + text.height).toBeLessThanOrEqual(bar.y);
});
