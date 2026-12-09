import { expect, it } from "vitest";
import * as A from "./actions";
import { releaseDate } from "./rules";
import { createSeed } from "./seed";

it("a receipt payment ends in a payout of 90% to the organizer and 10% to Lakbay", () => {
  const NOW = new Date("2026-12-01T02:00:00Z");
  const s0 = createSeed(NOW);
  const pkg = s0.packages.find((p) => p.id === "pk_siargao")!;
  const ben = s0.users.find((u) => u.email === "ben@example.test")!.id;
  const admin = s0.users.find((u) => u.role === "admin")!.id;
  s0.bookings = s0.bookings.filter((b) => b.travelerId !== ben);
  const r = A.requestBooking(s0, { packageId: pkg.id, travelerId: ben, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" }, NOW);
  let s = A.approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
  s = A.submitReceipt(s, { bookingId: r.bookingId, travelerId: ben, method: "gcash", referenceNumber: "R1", receiptName: "r.jpg", receiptData: null }, NOW);
  const p = s.payments.at(-1)!;
  s = A.verifyReceipt(s, { paymentId: p.id, adminId: admin, amountReceived: p.amount }, NOW);
  expect(() => A.releasePayout(s, { adminId: admin, bookingId: r.bookingId }, NOW)).toThrow(/Release opens/);
  const date = releaseDate(s.bookings.find((b) => b.id === r.bookingId)!, pkg.content);
  const after = new Date(new Date(`${date}T00:00:00+08:00`).getTime() + 36 * 3_600_000);
  s = A.releasePayout(s, { adminId: admin, bookingId: r.bookingId }, after);
  const rel = s.bookings.find((b) => b.id === r.bookingId)!.release!;
  expect(rel.cut).toBe(Math.round(p.amount * 0.1));
  expect(rel.amount).toBe(p.amount - rel.cut);
});
