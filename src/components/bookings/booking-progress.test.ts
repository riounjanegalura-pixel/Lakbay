import { describe, expect, it } from "vitest";
import { reconcile, rescheduleDeparture } from "@/lib/db/actions";
import { startOfDay } from "@/lib/db/rules";
import { createSeed } from "@/lib/db/seed";
import { bookingView } from "@/lib/db/selectors";
import type { DbState } from "@/lib/db/types";
import { dateChangeLapsed, dateChangeOpen, journeyOf, organizerJourneyOf } from "./booking-progress";

const NOW = new Date("2026-12-01T02:00:00Z"); // 10:00 in Manila
const plus = (date: string, d: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + d * 86_400_000).toISOString().slice(0, 10);

/** Ana's confirmed Siargao booking after the organizer moved the trip 30 days later, with no answer yet. */
function moved() {
  const s = createSeed(NOW);
  const ana = s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === "pk_siargao")!;
  const pkg = s.packages.find((p) => p.id === "pk_siargao")!;
  const next = rescheduleDeparture(
    s,
    { packageId: pkg.id, organizerId: pkg.organizerId, startDate: plus(pkg.content.startDate, 30), endDate: plus(pkg.content.endDate, 30), reason: "Typhoon" },
    NOW,
  );
  const newStart = startOfDay(next.packages.find((p) => p.id === "pk_siargao")!.content.startDate);
  return { s: next, id: ana.id, newStart };
}
const view = (s: DbState, id: string) => bookingView(s, id)!;

describe("dateChangeOpen", () => {
  it("is open before the new start day and closed from it, even before reconcile marks it lapsed", () => {
    const { s, id, newStart } = moved();
    const v = view(s, id);
    expect(v.dateChange?.status).toBe("open");
    expect(dateChangeOpen(v, new Date(newStart.getTime() - 1))).toBe(true);
    expect(dateChangeOpen(v, newStart)).toBe(false);
  });

  it("the journeys stop asking for an answer once the new dates have started", () => {
    const { s, id, newStart } = moved();
    const v = view(s, id);
    expect(journeyOf(v, NOW).now).toMatch(/trip dates changed/i);
    expect(journeyOf(v, newStart).now).not.toMatch(/trip dates changed/i);
    expect(organizerJourneyOf(v, NOW).now).toMatch(/accept the new dates/i);
    expect(organizerJourneyOf(v, newStart).now).not.toMatch(/accept the new dates/i);
  });
});

describe("dateChangeLapsed", () => {
  it("is false while the change can still be answered", () => {
    const { s, id } = moved();
    expect(dateChangeLapsed(view(s, id), NOW)).toBe(false);
  });

  it("is true from the new start day while the change is still marked open", () => {
    const { s, id, newStart } = moved();
    expect(dateChangeLapsed(view(s, id), newStart)).toBe(true);
  });

  it("is true for an active booking whose change reconcile marked lapsed", () => {
    const { s, id, newStart } = moved();
    const r = reconcile(s, newStart);
    const v = view(r, id);
    expect(v.dateChange?.status).toBe("lapsed");
    expect(v.booking.status).toBe("confirmed");
    expect(dateChangeLapsed(v, newStart)).toBe(true);
    expect(dateChangeOpen(v, newStart)).toBe(false);
  });

  it("is false for a booking that is no longer active", () => {
    const { s, id, newStart } = moved();
    const r = reconcile(s, newStart);
    r.bookings.find((b) => b.id === id)!.status = "cancelled";
    expect(dateChangeLapsed(view(r, id), newStart)).toBe(false);
  });

  it("is false for an answered change", () => {
    const { s, id, newStart } = moved();
    s.bookings.find((b) => b.id === id)!.dateChange!.status = "accepted";
    expect(dateChangeLapsed(view(s, id), newStart)).toBe(false);
  });
});
