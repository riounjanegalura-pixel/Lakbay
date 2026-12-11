import { expect, test } from "@playwright/test";
import { EMAILS, approveRequest, openPanel, openRecord, requestSeat, signInAs } from "./helpers";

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

test("a keydown with no key (browser autofill, password managers) does not throw", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/login");
  await expect(page.getByLabel("Email").or(page.getByRole("button", { name: "Sign out" }))).toBeVisible();
  await page.evaluate(() => {
    document.dispatchEvent(new Event("keydown", { bubbles: true }));
    window.dispatchEvent(new Event("keydown"));
  });
  await page.waitForTimeout(200);
  expect(errors).toEqual([]);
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

for (const width of [360, 1280]) {
  test(`demo clock pill and revert sheet at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    // Ben has an approved booking whose payment hold runs out within a day.
    await signInAs(page, EMAILS.ben);
    await requestSeat(page, /Mt\. Pulag/i);
    const url = page.url();
    await approveRequest(page, EMAILS.liza);
    await signInAs(page, EMAILS.ben);
    await page.goto(url);
    const main = page.getByRole("main");
    await expect(main).toContainText(/hold|held|pay/i);
    const held = main.getByText(/expired|cancelled/i);
    const heldCount = await held.count();
    const before = await main.innerText();
    const stored = () => page.evaluate(() => (localStorage.getItem("tripmate.db.v1") ?? "").length > 0);
    expect(await stored()).toBe(true);

    // Panel mode off: no pill.
    await expect(page.getByRole("region", { name: "Demo time" })).toHaveCount(0);

    await openPanel(page, "Screens");
    const dialog = page.getByRole("dialog", { name: "Panel mode" });
    await dialog.getByRole("button", { name: "Clock +7 days" }).click();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    const pill = page.getByRole("region", { name: "Demo time" });
    await expect(pill).toContainText("+7d 0h");
    const revert = pill.getByRole("button", { name: "Revert" });
    expect((await revert.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // The hold has run out: the booking page no longer reads as it did.
    await expect.poll(() => main.innerText()).not.toBe(before);
    const after = await main.innerText();
    expect(after).not.toBe(before);
    expect(await held.count()).toBeGreaterThanOrEqual(heldCount);

    // One change on this device since the clock moved.
    await openPanel(page, "Screens");
    await dialog.getByRole("button", { name: "Send a test notification", exact: true }).click();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    const box = (await pill.boundingBox())!;
    const qa = (await page.getByRole("button", { name: "Panel mode", exact: true }).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(qa.x + 1);
    if (width < 768) {
      const bar = await page.locator("nav").last().boundingBox();
      if (bar) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await revert.click();
    const sheet = page.getByRole("dialog", { name: /^Revert to / });
    await expect(sheet).toContainText("You made 1 change since then on this device");
    await page.screenshot({ path: `test-results/task5-sheet-${width}.png` });
    await sheet.getByRole("button", { name: "Revert data and clock" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "Reverted" })).toBeAttached();
    await expect(pill).toContainText("Real time");
    await expect(pill.getByRole("button", { name: "Revert" })).toHaveCount(0);
    await page.goto(url);
    await expect(page.getByRole("main")).toContainText(/hold|held|pay/i);
    await expect.poll(() => page.getByRole("main").innerText()).toBe(before);
    await page.screenshot({ path: `test-results/task5-pill-quiet-${width}.png` });
  });
}

for (const width of [768, 1280]) {
  test(`the demo time pill hides no header action at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const [email, path] of [[EMAILS.ana, "/trips"], [EMAILS.liza, "/organizer"]] as const) {
      await signInAs(page, email);
      await page.goto(path);
      await openPanel(page, "Controls");
      const dialog = page.getByRole("dialog", { name: "Panel mode" });
      if (!(await page.getByRole("region", { name: "Demo time" }).getByRole("button", { name: "Revert" }).isVisible())) {
        await dialog.getByRole("button", { name: "+1 day" }).click();
      }
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      const pill = page.getByRole("region", { name: "Demo time" });
      await expect(pill.getByRole("button", { name: "Revert" })).toBeVisible();
      await page.screenshot({ path: `test-results/task5-pill-${width}-${path.slice(1)}.png` });
      const pb = (await pill.boundingBox())!;
      const qb = (await page.getByRole("button", { name: "Panel mode", exact: true }).boundingBox())!;
      const hit = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      expect(hit(pb, qb)).toBe(false);
      const targets = page.locator("header a:visible, header button:visible, main a:visible, main button:visible");
      for (const el of await targets.all()) {
        const b = await el.boundingBox();
        if (b && b.y < 200) expect(hit(pb, b), `pill covers ${await el.innerText()}`).toBe(false);
      }
    }
  });
}
