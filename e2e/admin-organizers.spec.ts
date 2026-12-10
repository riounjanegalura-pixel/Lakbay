import { expect, test } from "@playwright/test";
import { EMAILS, signInAs, openRecord } from "./helpers";

test("admin verifies an organizer, then suspends and lifts with the right wording", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 780 });
  const doc = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("x") });

  await signInAs(page, "rico@example.test");
  await page.goto("/organizer/settings");
  await page.locator("#f-doc-id").setInputFiles(doc("id.pdf"));
  await page.locator("#f-doc-permit").setInputFiles(doc("permit.pdf"));
  await page.getByRole("button", { name: "Send for verification" }).click();
  await expect(page.getByRole("main").getByText("Documents sent.").filter({ visible: true })).toBeVisible();

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/organizers");
  const main = page.getByRole("main");
  const approve = main.getByRole("button", { name: "Approve Bagong Biyahe" });
  await openRecord(page, "Bagong Biyahe");
  await expect(approve).toBeVisible();
  await page.screenshot({ path: "test-results/admin-organizers-pending.png" });
  await approve.click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(main.getByRole("table").locator("tbody tr").filter({ hasText: "Bagong Biyahe" })).toContainText("Verified");

  const dialog = page.getByRole("dialog");
  await main.getByRole("button", { name: "Suspend Bagong Biyahe" }).click();
  await dialog.getByLabel("Reason").fill("Complaints to check.");
  await dialog.getByRole("button", { name: "Suspend", exact: true }).click();
  await expect(dialog).toBeHidden();
  // Suspended organizers move to the top.
  await expect(main.getByRole("table").locator("tbody tr").filter({ hasText: "Bagong Biyahe" })).toContainText("Suspended");

  await main.getByRole("button", { name: "Lift suspension Bagong Biyahe" }).click();
  await expect(dialog.getByText("Their trips show again")).toBeVisible();
});
