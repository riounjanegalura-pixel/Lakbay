import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a live package opens unchanged, and a small edit goes live without the admin", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.marco);
  // A live trip with a fee already set lets us isolate a meeting-point-only edit.
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("tripmate.db.v1")!);
    state.packages.find((p: { id: string }) => p.id === "pk_siargao").content.processingFeePercent = 0;
    localStorage.setItem("tripmate.db.v1", JSON.stringify(state));
  });
  await page.goto("/organizer/packages/pk_siargao");
  const main = page.getByRole("main");
  await expect(main.getByText("No changes")).toBeVisible();
  await expect(main.getByText("These changes wait for admin approval")).toHaveCount(0);
  await expect(main.getByText("Ready to publish")).toHaveCount(0);

  await main.getByLabel("Meeting point").fill("Sayak Airport arrivals, gate 1");
  await main.getByRole("button", { name: "Save changes" }).filter({ visible: true }).click();
  await expect(main.getByText("Saved", { exact: true })).toBeInViewport();
  await page.screenshot({ path: "test-results/editor-phone.png" });

  await main.getByRole("link", { name: "See what travelers see" }).click();
  await expect(page).toHaveURL(/\/trips\/pk_siargao/);
  await expect(page.getByText("Sayak Airport arrivals, gate 1").first()).toBeVisible();
  await page.screenshot({ path: "test-results/editor-preview.png" });
});
