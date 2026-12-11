import { expect, test, type Page } from "@playwright/test";
import { EMAILS, REAL_PASSWORD, signOutViaLogin, signUpReal } from "./helpers";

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

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const pw = (page: Page, label: string | RegExp) => page.getByLabel(label, { exact: false }).first();

for (const width of [360, 1280]) {
  test(`sign in with a password at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await signedOutAt(page, "/login");
    await expect(page.getByText("lakbay-demo").first()).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await page.getByLabel("Email").fill(EMAILS.ana);
    await pw(page, "Password").fill("wrong-pass1");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Email or password is wrong.")).toBeVisible();
    // Unknown email gets the same message.
    await page.getByLabel("Email").fill("nobody@example.test");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Email or password is wrong.")).toBeVisible();
    // Show / Hide toggles the field type and is a 44px target.
    const field = pw(page, "Password");
    await expect(field).toHaveAttribute("type", "password");
    const toggle = page.getByRole("button", { name: "Show password" });
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await toggle.click();
    await expect(field).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await page.getByLabel("Email").fill(EMAILS.ana);
    await field.fill("lakbay-demo");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  });
}

test("sign up: weak password refused, strong reaches the code step, account made after Skip", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signedOutAt(page, "/signup");
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByLabel("Full name").fill("Dana Cruz");
  await page.getByLabel("Email").fill(`dana${Date.now()}@example.test`);
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await expect(page.getByText("This is a demo. Don't reuse a password you use anywhere else.")).toBeVisible();
  await pw(page, "Password").fill("short");
  await expect(page.getByText(/strength/i).first()).toBeVisible();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use 8 or more characters with a letter and a number.").first()).toBeVisible();
  await pw(page, "Password").fill("Sturdy-pass9");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Skip the code" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/signup"));
});

test("forgot: a sample account is refused with the demo-password message", async ({ page }) => {
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(EMAILS.ben);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByText("Sample accounts keep the demo password lakbay-demo. Sign up with a real email to choose your own.")).toBeVisible();
});

test("forgot: email, code, new password, then signed in", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const email = await signUpReal(page);
  await signOutViaLogin(page);
  await page.goto("/forgot");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill("424242");
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await pw(page, "New password").fill("abc");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Use 8 or more characters with a letter and a number.").first()).toBeVisible();
  await pw(page, "New password").fill("lakbay-demo9");
  await page.getByRole("button", { name: "Save password" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/forgot"));
});

test("profile: a sample account sees why it cannot change its password", async ({ page }) => {
  await signedOutAt(page, "/login");
  await page.getByLabel("Email").fill(EMAILS.ana);
  await pw(page, "Password").fill("lakbay-demo");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/profile");
  await expect(page.getByText("Sample accounts keep the demo password lakbay-demo.")).toBeVisible();
  await expect(page.getByRole("button", { name: /change password/i })).toHaveCount(0);
});

test("profile: change password in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signUpReal(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: /change password/i }).click();
  const d = page.getByRole("dialog");
  await expect(d.getByText("This is a demo. Don't reuse a password you use anywhere else.")).toBeVisible();
  await d.getByLabel("Current password").fill("nope-nope1");
  await d.getByLabel("New password").fill("lakbay-demo9");
  await d.getByRole("button", { name: "Save password" }).click();
  await expect(d.getByText("Your current password is wrong.")).toBeVisible();
  await d.getByLabel("Current password").fill(REAL_PASSWORD);
  await d.getByRole("button", { name: "Save password" }).click();
  await expect(d).toBeHidden();
  await expect(page.getByText("Password changed")).toBeVisible();
});
