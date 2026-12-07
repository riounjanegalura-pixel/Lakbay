import { expect, test, type Page } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

async function noSidewaysScroll(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw, `scrollWidth ${sw} vs clientWidth ${cw}`).toBeLessThanOrEqual(cw);
}

/** A fresh browser starts with a demo account signed in: sign out at /login first. */
async function signOut(page: Page) {
  await page.goto("/login");
  const out = page.getByRole("button", { name: "Sign out" });
  await expect(out.or(page.getByLabel("Email"))).toBeVisible();
  if (await out.isVisible()) await out.click();
  await expect(page.getByLabel("Email")).toBeVisible();
}

test.describe("landing page, signed out", () => {
  test.beforeEach(async ({ page }) => {
    await signOut(page);
  });

  test("says how the money moves now", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Find a group trip. Know exactly what you owe." })).toBeVisible();
    await expect(page.getByText("You pay Lakbay.")).toBeVisible();
    const how = page.locator("section", { has: page.getByRole("heading", { name: "How booking works" }) });
    await expect(how.getByText(/keeps 10% as its platform fee/)).toBeVisible();
    for (const step of ["Request", "Organizer approves", "Pay and upload receipt", "Lakbay verifies", "Confirmed"])
      await expect(how.getByRole("heading", { level: 3, name: step, exact: true })).toBeVisible();
    await expect(page.getByText("Refundable po ba?")).toBeVisible();
    await expect(page.getByText(/full refund or a travel fund with the same organizer/)).toBeVisible();
    await expect(page.getByText(/less a 10% platform fee/)).toBeVisible();
    await expect(page.getByText(/never takes your money|straight to the organizer/i)).toHaveCount(0);
  });

  test("the booking route mounts its 3D ticket on a capable desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.waitForLoadState("load");
    const strip = page.locator(".route-ticket");
    await strip.scrollIntoViewIfNeeded();
    // "live" where WebGL and the device allow it; otherwise the poster stays and says why.
    await expect(strip).toHaveAttribute("data-scene", /^(live|off)$/, { timeout: 15_000 });
    if ((await strip.getAttribute("data-scene")) === "live") await expect(strip.locator("canvas")).toHaveCount(1);
    else await expect(strip).toHaveAttribute("data-scene-reason", /.+/);
    await noSidewaysScroll(page);
  });

  test("reduced motion keeps the still ticket and loads no scene", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const strip = page.locator(".route-ticket");
    await expect(strip).toHaveAttribute("data-scene", "off");
    await expect(strip).toHaveAttribute("data-scene-reason", "reduced-motion");
    await strip.scrollIntoViewIfNeeded();
    await expect(strip.locator(".rt-ticket")).toBeVisible();
    await expect(strip.locator("canvas")).toHaveCount(0);
    await expect(strip.locator(".rt-stop[data-reached]")).toHaveCount(1);
  });

  test("no sideways scroll at 360px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.locator(".route-ticket").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await noSidewaysScroll(page);
    // Through the questions carousel and to the end of the journey: still no sideways scroll.
    await page.getByRole("list", { name: "Questions joiners ask" }).scrollIntoViewIfNeeded();
    await noSidewaysScroll(page);
    await scrollJourneyTo(page, 1);
    await noSidewaysScroll(page);
  });

  test("the journey pins and swaps the step text as you scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.waitForLoadState("load");
    const journey = page.locator(".journey");
    // Pinned from first paint on a capable device; a device the boot script calls weak, or one
    // without WebGL, gets the plain list instead (covered by the reduced-motion test).
    const lite = await page.evaluate(() => document.documentElement.dataset.motion === "lite");
    test.skip(lite, "this machine counts as a weak device, so the journey is the plain list");
    await expect(journey).toHaveAttribute("data-pinned", "");
    const current = journey.locator('[aria-current="step"] h3');

    await scrollJourneyTo(page, 0);
    await expect(current).toHaveText("Request");
    await scrollJourneyTo(page, 0.5);
    await expect(current).toHaveText("Pay and upload receipt");
    await scrollJourneyTo(page, 1);
    await expect(current).toHaveText("Confirmed");
    // The stage stays on screen while pinned, and the reached stops follow (scene or not).
    await expect(page.getByRole("heading", { name: "How booking works" })).toBeInViewport();
    await expect(journey.locator(".rt-stop[data-reached]")).toHaveCount(5, { timeout: 5_000 });
    // Back up: it rewinds.
    await scrollJourneyTo(page, 0.25);
    await expect(current).toHaveText("Organizer approves");
  });

  test("the questions carousel holds every question and moves with the buttons", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/");
    const list = page.getByRole("list", { name: "Questions joiners ask" });
    await expect(list.getByRole("listitem")).toHaveCount(6);
    await list.scrollIntoViewIfNeeded();
    const left = () => list.evaluate((el) => el.scrollLeft);
    const before = await left();
    await page.getByRole("button", { name: "Next question" }).click();
    await expect.poll(left).toBeGreaterThan(before + 100);
    await page.getByRole("button", { name: "Previous question" }).click();
    await expect.poll(left).toBeLessThan(before + 20);
    await noSidewaysScroll(page);
  });

  test("reduced motion: the journey is the plain list, unpinned, with no scene", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForLoadState("load");
    const journey = page.locator(".journey");
    await journey.scrollIntoViewIfNeeded();
    await expect(journey).not.toHaveAttribute("data-pinned", "");
    await expect(journey.locator(".journey-stage")).toHaveCSS("position", "static");
    // All five steps are shown at once, each in its own place (a grid), not stacked in one cell.
    const spots = await journey
      .locator(".route-step")
      .evaluateAll((els) => els.map((e) => `${Math.round(e.getBoundingClientRect().top)},${Math.round(e.getBoundingClientRect().left)}`));
    expect(new Set(spots).size).toBe(5);
    for (const el of await journey.locator(".route-step").all()) await expect(el).toHaveCSS("opacity", "1");
    await expect(page.locator("canvas")).toHaveCount(0);
  });
});

/** Scroll so the journey's tall track is `f` (0 to 1) of the way through its pinned stretch. */
async function scrollJourneyTo(page: Page, f: number) {
  await page.evaluate((f) => {
    const track = document.querySelector(".journey-track");
    if (!track) return;
    const r = track.getBoundingClientRect();
    const top = r.top + window.scrollY;
    window.scrollTo(0, top + Math.max(0, r.height - window.innerHeight) * f);
  }, f);
}

test("signed in, home still shows Your trips and how booking works", async ({ page }) => {
  await signInAs(page, EMAILS.ana);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your trips" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "How booking works" })).toBeVisible();
  await expect(page.getByText("Refundable po ba?")).toBeHidden();
  // Signed in, "How booking works" is the plain list: no pinned scroll story.
  await expect(page.locator(".journey")).not.toHaveAttribute("data-pinned", "");
});
