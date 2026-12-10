import { expect, test } from "@playwright/test";
import { EMAILS, openPanel, signInAs, openRecord } from "./helpers";

test("nothing shows until the secret, and typing it in a text box does nothing", async ({ page }) => {
  await page.goto("/login");
  const out = page.getByRole("button", { name: "Sign out" });
  const email = page.getByLabel("Email");
  await expect(out.or(email)).toBeVisible();
  if (await out.isVisible()) await out.click();
  await email.pressSequentially("lakbayqa");
  await expect(page.getByRole("button", { name: "Panel mode" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /QA tour|Demo controls/ })).toHaveCount(0);

  await page.goto("/trips?panel=lakbayqa");
  await expect(page.getByRole("dialog", { name: "Panel mode" })).toBeVisible();
  await expect(page).toHaveURL(/\/trips$/);
  await page.getByRole("tab", { name: "Controls" }).click();
  await page.getByRole("button", { name: "Turn panel mode off" }).click();
  await expect(page.getByRole("button", { name: "Panel mode" })).toHaveCount(0);
});

test("the QR walkthrough moves from person to person as each step is done", async ({ page }) => {
  test.setTimeout(180_000);
  let paid = false;
  await page.route("**/api/qr", (r) => r.fulfill({ json: { intentId: "pi_walk12345", image: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" } }));
  await page.route("**/api/qr/check", (r) => r.fulfill({ json: paid ? { state: "paid", paymentId: "pay_walk1" } : { state: "waiting" } }));
  await signInAs(page, EMAILS.ana);
  await page.goto("/trips");
  await openPanel(page, "Walkthroughs");
  await page.getByRole("button", { name: /^Book and pay by QR/ }).click();

  const guide = page.getByRole("region", { name: "Walkthrough" });
  const next = guide.getByRole("button", { name: "Next step" });
  await expect(guide).toContainText("step 1 of 6");
  await expect(page).toHaveURL(/\/book$/);
  await expect(next).toBeDisabled();

  await page.getByLabel("Joiner 1: your full name").fill("Ana Reyes");
  await page.getByRole("group", { name: "Joiner 1: birth date" }).getByRole("spinbutton", { name: "Month" }).click();
  await page.keyboard.type("04121995");
  await page.getByLabel("Contact name").fill("Lita Reyes");
  await page.getByLabel("Contact phone").fill("0917 555 0142");
  await page.getByRole("button", { name: /send request for 1 joiner/i }).click();
  // Ana may have another trip close by: the form then asks her to say she saw it.
  const seen = page.getByRole("checkbox", { name: /seen|close/i });
  if (await seen.isVisible()) {
    await seen.check();
    await page.getByRole("button", { name: /send request for 1 joiner/i }).click();
  }
  await expect(page).toHaveURL(/\/bookings\/[^/]+$/);

  await next.click();
  await expect(page).toHaveURL(/\/organizer\/requests$/);
  await openRecord(page, "Ana Reyes");
  await page.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
  await next.click();
  await expect(page).toHaveURL(/\/pay$/);
  await page.getByRole("button", { name: "Show QR code" }).click();
  paid = true;
  await expect(page.getByRole("heading", { level: 1, name: "Payment received" })).toBeVisible({ timeout: 15_000 });
  await next.click();
  await expect(guide).toContainText("step 4 of 6");
  await next.click();
  await expect(page).toHaveURL(/\/organizer\/departures\//);
  await next.click();
  await expect(page).toHaveURL(/\/admin$/);
  await guide.getByRole("button", { name: "Finish" }).click();
  await expect(guide).toHaveCount(0);
});

test("every walkthrough can start on the sample data", async ({ page }) => {
  await page.goto("/trips");
  for (const name of ["Book and pay by QR", "Pay with a receipt", "Cancel and refund", "Post a new trip", "Report a problem", "Suspended organizer"]) {
    await openPanel(page, "Walkthroughs");
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    await expect(page.getByRole("region", { name: "Walkthrough" })).toContainText("step 1 of");
  }
});
