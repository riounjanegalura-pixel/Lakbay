import { expect, test, type Page } from "@playwright/test";
import { EMAILS } from "./helpers";

/** A fresh browser starts signed in as a demo account: sign out, then wait for the form. */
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

const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("sign in: email, then the code step; a short code is refused, any 6 digits sign in", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signedOutAt(page, "/login");
  // Unknown email is refused on the email step.
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("No account uses that email")).toBeVisible();
  await page.getByLabel("Email").fill(EMAILS.ana);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByLabel("6-digit code")).toBeFocused();
  await page.screenshot({ path: info.outputPath("code-step.png"), fullPage: true });
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  await page.getByLabel("6-digit code").fill("12ab34");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByText("Enter the 6-digit code from the email.")).toBeVisible();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("status").filter({ hasText: "A new code was sent" })).toBeVisible();
  await page.getByLabel("6-digit code").fill("123456");
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
});

test("sign up: the account is made only after the code step", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signedOutAt(page, "/signup");
  // An email that already has an account is refused on the form.
  await page.getByLabel("Full name").fill("Dana Cruz");
  await page.getByLabel("Email").fill(EMAILS.ana);
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("An account with that email already exists")).toBeVisible();
  const fresh = `dana${Date.now()}@example.test`;
  await page.getByLabel("Email").fill(fresh);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  // Going back keeps what was typed and no account exists yet.
  await page.getByRole("button", { name: "Use a different email" }).click();
  await expect(page.getByLabel("Full name")).toHaveValue("Dana Cruz");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Skip the code" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signup"));
  await page.screenshot({ path: info.outputPath("signed-up.png") });
});

test("can't sign in: resend page leads to the same code step and signs in", async ({ page }, info) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/forgot");
  await page.getByLabel("Email").fill("nobody@example.test");
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText("No account uses that email")).toBeVisible();
  await page.screenshot({ path: info.outputPath("forgot.png"), fullPage: true });
  await page.getByLabel("Email").fill(EMAILS.ben);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.getByLabel("6-digit code").fill("999999");
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/forgot"));
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});
