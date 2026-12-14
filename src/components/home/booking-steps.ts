/**
 * "How booking works" on the landing page. The titles are the same words, in the same order,
 * as the progress indicator on every booking screen (`JOURNEY_STEPS` in booking-progress.tsx);
 * booking-steps.test.ts keeps them in step. Keep every body true to the rules in
 * docs/superpowers/specs/2026-12-04-lakbay-rules-design.md and 2026-12-14-booking-credit-auth-design.md.
 */
export const BOOKING_STEPS = [
  { title: "Book", body: "Say who's going and how you'll pay. There is no approval to wait for." },
  { title: "Pay by QR or receipt", body: "Pay it to Lakbay within 24 hours with the QR code on the pay page, or send it to Lakbay another way and upload the receipt. Your seats are taken once your payment is in." },
  { title: "Lakbay verifies", body: "An admin checks your receipt against the amount that arrived." },
  {
    title: "Confirmed",
    body: "Your seat is booked. Pay any balance by its due date. If it's still unpaid a week before the trip, the booking is cancelled and the down payment isn't refunded.",
  },
] as const;
