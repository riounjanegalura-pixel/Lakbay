import { expect, test } from "@playwright/test";
import { EMAILS, signInAs } from "./helpers";

test("a traveler sees the wallet page, empty at first, on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signInAs(page, EMAILS.ana);
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Travel fund wallet" })).toBeVisible();
  await expect(page.getByText("No travel funds")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("a fund can be used from the wallet; an expired one cannot", async ({ page }) => {
  await signInAs(page, EMAILS.ana);
  await page.goto("/wallet");
  await page.getByRole("button", { name: "QA tour" }).click();
  await page.getByRole("button", { name: "Make a travel fund (traveler)" }).click();
  // Add an already expired copy next to the fresh one.
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem("tripmate.db.v1")!);
    const state = db.travelFunds ? db : db.state;
    state.travelFunds.push({ ...state.travelFunds[0], id: "tf_old", expiresOn: "2020-01-01" });
    localStorage.setItem("tripmate.db.v1", JSON.stringify(db));
  });
  await page.reload();
  await expect(page.getByText(/to use with /)).toBeVisible();
  const cards = page.getByTestId("fund-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByRole("link", { name: /See trips by / })).toHaveAttribute("href", /\/organizers\//);
  await expect(cards.last().getByText("Expired", { exact: true })).toBeVisible();
  await expect(cards.last().getByRole("link", { name: /See trips by / })).toHaveCount(0);
  for (const [name, width, height] of [["m", 360, 780], ["d", 1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `test-results/wallet-${name}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});
