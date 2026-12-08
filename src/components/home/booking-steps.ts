/**
 * "How booking works" on the landing page. The titles are the same words, in the same order,
 * as the progress indicator on every booking screen (`JOURNEY_STEPS` in booking-progress.tsx);
 * booking-steps.test.ts keeps them in step. Keep every body true to the rules in
 * docs/superpowers/specs/2026-12-04-lakbay-rules-design.md.
 */
export const BOOKING_STEPS = [
  { title: "Request", body: "Say who's going. Your slots are held for 24 hours while the organizer replies." },
  { title: "Organizer approves", body: "Once they say yes, you see how much to pay first." },
  { title: "Pay by QR or receipt", body: "Pay it to Lakbay within 24 hours by scanning the QR with GCash, Maya or your bank app, or send it to Lakbay another way and upload the receipt." },
  { title: "Lakbay verifies", body: "An admin checks your receipt against the amount that arrived." },
  {
    title: "Confirmed",
    body: "Your seat is booked. Pay any balance by its due date. If it's still unpaid a week before the trip, the booking is cancelled and the down payment isn't refunded.",
  },
] as const;
