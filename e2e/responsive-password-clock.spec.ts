import { expect, test, type Locator, type Page } from "@playwright/test";
import { signOutViaLogin, signUpReal } from "./helpers";

const WIDTHS = [320, 360, 768, 1280];
const pw = (page: Page, label: string) => page.getByLabel(label, { exact: false }).first();

async function signedOutAt(page: Page, path: string) {
  await page.goto(path);
  const out = page.getByRole("button", { name: "Sign out and use another account" });
  const email = page.getByLabel("Email");
  await expect(out.or(email)).toBeVisible();
  if (await out.isVisible()) {
    await out.click();
    await expect(email).toBeVisible();
  }
}

/** Layout, 44px targets, focus ring and a screenshot for whatever is on screen inside `scope`. */
async function sweep(page: Page, scope: Locator, name: string, width: number) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name}: sideways scroll`).toBeLessThanOrEqual(0);

  const offenders = await scope.evaluate((root) => {
    const bad: string[] = [];
    for (const el of Array.from(root.querySelectorAll<HTMLElement>("button, input, a[href], select, textarea"))) {
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const input = el as HTMLInputElement;
      let target: HTMLElement = el;
      if (el.tagName === "INPUT" && ["radio", "checkbox"].includes(input.type)) target = el.closest("label") ?? el;
      if (el.classList.contains("sr-only")) continue;
      const r = target.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.height < 43) {
        bad.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? input.name ?? "").trim().slice(0, 40)}" ${Math.round(r.height * 10) / 10}px`);
      }
    }
    return bad;
  });
  expect(offenders, `${name}: controls under 44px at ${width}px: ${offenders.join("; ")}`).toEqual([]);

  // The first Tab lands on a control with a visible ring.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "nothing focused";
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
    const shadow = cs.boxShadow !== "none";
    const wrapper = el.closest("[class*='focus-within']") !== null;
    return outline || shadow || wrapper ? "ok" : `no ring on <${el.tagName.toLowerCase()}> ${el.textContent?.slice(0, 30) ?? ""}`;
  });
  expect(ring, `${name}: focus ring at ${width}px`).toBe("ok");

  await page.screenshot({ path: `test-results/responsive/${name}-${width}.png`, fullPage: true });
}

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("login, signup (both roles), forgot and their later steps", async ({ page }) => {
      test.setTimeout(120_000);
      const main = page.getByRole("main");

      await signedOutAt(page, "/login");
      await sweep(page, main, "login", width);

      await signedOutAt(page, "/signup");
      await expect(page.getByLabel("Full name")).toBeVisible();
      await sweep(page, main, "signup-traveler", width);

      await page.getByRole("radio", { name: /run group trips/i }).check();
      await sweep(page, main, "signup-organizer", width);

      await page.getByRole("radio", { name: /join group trips/i }).check();
      await page.getByLabel("Full name").fill("Dana Cruz");
      await page.getByLabel("Email").fill(`dana${width}${Date.now()}@example.test`);
      await page.getByLabel("Mobile number").fill("0917 123 4567");
      await pw(page, "Password").fill("Sturdy-pass9");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
      await sweep(page, main, "signup-code", width);

      await page.goto("/forgot");
      await sweep(page, main, "forgot", width);
      const real = await signUpReal(page);
      await signOutViaLogin(page);
      await page.goto("/forgot");
      await page.getByLabel("Email").fill(real);
      await page.getByRole("button", { name: "Send code" }).click();
      await page.getByLabel("6-digit code").fill("424242");
      await page.getByRole("button", { name: "Verify" }).click();
      await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
      await pw(page, "New password").fill("abc");
      await page.getByRole("button", { name: "Save password" }).click();
      await sweep(page, main, "forgot-new-password", width);
    });

    test("profile change password sheet", async ({ page }) => {
      await signUpReal(page);
      await page.goto("/profile");
      await page.getByRole("button", { name: /change password/i }).click();
      const d = page.getByRole("dialog");
      await expect(d).toBeVisible();
      await d.getByLabel("Current password").fill("x");
      await sweep(page, d, "profile-change-password", width);
    });
  });
}
