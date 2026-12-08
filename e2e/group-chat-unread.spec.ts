import { expect, test } from "@playwright/test";
import { EMAILS, approveRequest, requestSeat, signInAs, uploadReceipt, verifyReceipt } from "./helpers";

test("a confirmed traveler sees the meet-up card, and the group chat count goes from red to grey", async ({ page }) => {
  test.setTimeout(180_000);
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const url = page.url();
  await approveRequest(page, EMAILS.liza);
  await signInAs(page, EMAILS.ben);
  await page.goto(`${url}/pay`);
  await uploadReceipt(page);
  await verifyReceipt(page);

  // The organizer says something in the group chat.
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/departures");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByLabel("Message to the group").fill("Meet at the ranger station at 4 PM");
  await page.getByRole("button", { name: /^send/i }).click();
  await expect(page.getByText("Meet at the ranger station at 4 PM")).toBeVisible();
  await page.getByLabel("Message to the group").fill("Bring a jacket");
  await page.getByRole("button", { name: /^send/i }).click();
  await expect(page.getByText("Bring a jacket")).toBeVisible();

  // Ben: a Meet-up card instead of the repeated "You're set", with a red 1 on the group button.
  await signInAs(page, EMAILS.ben);
  await page.goto(url);
  await expect(page.getByRole("heading", { name: /Leaves in \d+ days/ })).toBeVisible();
  await expect(page.getByText("You're set")).toHaveCount(0);
  await expect(page.getByText("Booked by you")).toBeVisible();
  const button = page.getByRole("link", { name: /Open the group page/ });
  await expect(button.getByText("2 unread", { exact: true })).toBeVisible();
  await page.goto("/bookings?tab=upcoming");
  await expect(page.getByRole("listitem").filter({ hasText: "Mt. Pulag" }).getByText("2 unread", { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Mt. Pulag" }).getByText(/Leaves in \d+ days/)).toBeVisible();

  // Opening the group page on Announcements leaves it red; the Chat tab turns it grey.
  await page.goto(`${url}/group`);
  const chatTab = page.getByRole("tab", { name: /^Chat/ });
  await expect(chatTab.getByText("2 unread", { exact: true })).toBeVisible();
  await chatTab.click();
  // One "New messages" line, a day label, and the organizer's name once for two back-to-back messages.
  await expect(page.getByText("New messages", { exact: true })).toBeVisible();
  await expect(page.getByRole("log", { name: "Group chat" }).getByText("Today")).toBeVisible();
  await expect(page.getByRole("log", { name: "Group chat" }).getByText("Bundok at Bayan", { exact: true })).toHaveCount(1);
  await expect(chatTab.getByText("2 messages, all read")).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole("link", { name: /Open the group page/ }).getByText("2 messages, all read")).toBeVisible();
  await page.screenshot({ path: "test-results/confirmed-meetup.png", fullPage: true });

  // Messages lists the group chat, and its row opens the Chat tab. The booking links to the organizer.
  await page.goto("/messages");
  await page.getByRole("link", { name: /Group chat.*Mt\. Pulag/ }).click();
  await expect(page.getByRole("tab", { name: /^Chat/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("log", { name: "Group chat" }).getByText("Bring a jacket")).toBeInViewport();
  await page.goto(url);
  await page.getByRole("link", { name: /Message the organizer/ }).click();
  await expect(page.getByRole("heading", { name: "Bundok at Bayan" })).toBeVisible();
});
