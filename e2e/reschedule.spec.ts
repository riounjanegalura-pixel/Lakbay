import { expect, test } from "@playwright/test";
import { approveRequest, dateIn, EMAILS, monthDay, requestSeat, signInAs } from "./helpers";

test("organizer reschedules, traveler accepts, admin sees it listed", async ({ page }) => {
  await signInAs(page, EMAILS.ben);
  await requestSeat(page, /Mt\. Pulag/i);
  const bookingUrl = page.url();
  await approveRequest(page, EMAILS.liza);

  await page.goto("/organizer/departures");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByRole("button", { name: /reschedule/i }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New start date").fill(dateIn(150));
  await dialog.getByLabel("New end date").fill(dateIn(152));
  await dialog.getByLabel("Reason for moving the trip").fill("Typhoon warning on the departure date");
  await dialog.getByRole("button", { name: "Move the trip" }).click();
  await expect(dialog).toBeHidden();

  await signInAs(page, EMAILS.ben);
  await page.goto("/bookings?tab=pending");
  await expect(page.getByText(/Rescheduled by .*: Typhoon warning/).first()).toBeVisible();
  await page.goto("/trips");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await expect(page.getByText("Reason: Typhoon warning on the departure date")).toBeVisible();
  await page.screenshot({ path: "test-results/trip-rescheduled.png" });
  await page.goto(bookingUrl);
  await expect(page.getByText(/moved this trip: Typhoon warning/)).toBeVisible();
  await page.getByRole("button", { name: "Accept the new dates" }).click();
  await expect(page.getByText("You accepted the new dates")).toBeVisible();
  // The reason stays on the booking after the answer.
  await page.reload();
  await expect(page.getByText("Reason: Typhoon warning on the departure date")).toBeVisible();
  await page.screenshot({ path: "test-results/booking-rescheduled.png" });

  await signInAs(page, EMAILS.admin);
  await page.goto("/admin/listings");
  const section = page.getByRole("region", { name: "Rescheduled departures" });
  await expect(section).toBeVisible();
  await expect(section.getByText(/Mt\. Pulag/i).first()).toBeVisible();
  await expect(section.getByText(new RegExp(`${monthDay(dateIn(150))}(?!\\d)`)).first()).toBeVisible();
  await expect(section.getByText(/Typhoon warning on the departure date/).first()).toBeVisible();
});

test("the organizer names the reason for moving a trip, calamity included", async ({ page }) => {
  await signInAs(page, EMAILS.liza);
  await page.goto("/organizer/departures");
  await page.getByRole("link", { name: /Mt\. Pulag/i }).first().click();
  await page.getByRole("button", { name: /reschedule/i }).first().click();
  const dialog = page.getByRole("dialog");
  const why = dialog.getByRole("group", { name: "Why is the trip moving?" });
  await expect(why.getByRole("radio")).toHaveCount(3);
  await expect(dialog.getByText(/1 booking\s*\(1 seat\) from 1 traveler/)).toBeVisible();
  await why.getByRole("radio", { name: /Weather or calamity/ }).check();
  await expect(why.getByRole("radio", { name: /Weather or calamity/ })).toBeChecked();
  await dialog.screenshot({ path: "test-results/reschedule-reason.png" });
  await dialog.getByLabel("New start date").fill(dateIn(150));
  await dialog.getByLabel("New end date").fill(dateIn(152));
  await dialog.getByLabel("Reason for moving the trip").fill("Typhoon warning");
  await dialog.getByRole("button", { name: "Move the trip" }).click();
  await expect(dialog).toBeHidden();
});
