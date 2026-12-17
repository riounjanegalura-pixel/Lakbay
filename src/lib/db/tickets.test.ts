import { describe, expect, it } from "vitest";
import { markTicketClaimed, markTicketSent } from "./actions";
import { EMAILED } from "../mail";
import { SELF_SENT_TICKET, ticketRefusal } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

// bk_107: u_ben on a u_org1 trip, confirmed and fully paid. bk_103: u_ana on a u_org1 trip, down payment only.
const NOW = new Date("2026-03-01T02:00:00.000Z");
const fresh = () => createSeed(NOW);
const booking = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;

describe("ticketRefusal", () => {
  it("allows a fully paid confirmed booking on the organizer's own trip", () => {
    expect(ticketRefusal(fresh(), "bk_107", "u_org1")).toBeNull();
  });

  it("allows a fully paid completed booking", () => {
    const s = fresh();
    booking(s, "bk_107").status = "completed";
    expect(ticketRefusal(s, "bk_107", "u_org1")).toBeNull();
  });

  it("allows a booking with only the down payment", () => {
    const s = fresh();
    expect(booking(s, "bk_103").paymentStatus).toBe("partially_paid");
    expect(ticketRefusal(s, "bk_103", "u_org1")).toBeNull();
  });

  it("refuses a cancelled booking even if it was fully paid", () => {
    const s = fresh();
    booking(s, "bk_107").status = "cancelled";
    expect(ticketRefusal(s, "bk_107", "u_org1")).toMatch(/confirmed booking/);
  });

  it("refuses another organizer's trip", () => {
    expect(ticketRefusal(fresh(), "bk_107", "u_org2")).toMatch(/organizer/);
  });

  it("refuses a booking that does not exist", () => {
    expect(ticketRefusal(fresh(), "bk_nope", "u_org1")).toBe("Booking not found.");
  });
});

describe("markTicketSent", () => {
  it("records the file name and when it was sent", () => {
    const s = markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: "ferry.pdf" }, NOW);
    expect(booking(s, "bk_107").ticket).toEqual({ fileName: "ferry.pdf", sentAt: NOW.toISOString() });
  });

  it("tells the traveler in the app, under a title that is not emailed again", () => {
    const before = fresh();
    const s = markTicketSent(before, { bookingId: "bk_107", organizerId: "u_org1", fileName: "ferry.pdf" }, NOW);
    const n = s.notifications[0];
    expect(s.notifications).toHaveLength(before.notifications.length + 1);
    expect(n.userId).toBe("u_ben");
    expect(n.href).toBe("/bookings/bk_107");
    expect(n.title).not.toBe("Your e-ticket");
    expect(EMAILED.has(n.title)).toBe(false);
  });

  it("records a ticket the organizer sent themselves, with a label that is not a file", () => {
    const s = markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: SELF_SENT_TICKET }, NOW);
    expect(booking(s, "bk_107").ticket?.fileName).toBe(SELF_SENT_TICKET);
    expect(SELF_SENT_TICKET).not.toMatch(/\.[a-z]{3,4}$/i);
  });

  it("refuses anyone but the trip's organizer, and bookings that are not confirmed", () => {
    expect(() => markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org2", fileName: "a.pdf" }, NOW)).toThrow(/organizer/);
    const s = fresh();
    booking(s, "bk_103").status = "cancelled";
    expect(() => markTicketSent(s, { bookingId: "bk_103", organizerId: "u_org1", fileName: "a.pdf" }, NOW)).toThrow(/confirmed booking/);
  });

  it("needs a file name", () => {
    expect(() => markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: "  " }, NOW)).toThrow();
  });

  it("sending again moves the date and clears an earlier claim", () => {
    const later = new Date(NOW.getTime() + 86_400_000);
    const sent = markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: "old.pdf" }, NOW);
    const claimed = markTicketClaimed(sent, { bookingId: "bk_107", organizerId: "u_org1" }, NOW);
    const again = markTicketSent(claimed, { bookingId: "bk_107", organizerId: "u_org1", fileName: "new.pdf" }, later);
    expect(booking(again, "bk_107").ticket).toEqual({ fileName: "new.pdf", sentAt: later.toISOString() });
  });

  it("does not change the state it was given", () => {
    const s = fresh();
    markTicketSent(s, { bookingId: "bk_107", organizerId: "u_org1", fileName: "ferry.pdf" }, NOW);
    expect(booking(s, "bk_107").ticket).toBeUndefined();
  });
});

describe("markTicketClaimed", () => {
  it("needs the ticket to be sent first", () => {
    expect(() => markTicketClaimed(fresh(), { bookingId: "bk_107", organizerId: "u_org1" }, NOW)).toThrow(/sen[dt]/i);
  });

  it("records when the traveler claimed it", () => {
    const later = new Date(NOW.getTime() + 3_600_000);
    const sent = markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: "ferry.pdf" }, NOW);
    const s = markTicketClaimed(sent, { bookingId: "bk_107", organizerId: "u_org1" }, later);
    expect(booking(s, "bk_107").ticket).toEqual({ fileName: "ferry.pdf", sentAt: NOW.toISOString(), claimedAt: later.toISOString() });
  });

  it("refuses another organizer", () => {
    const sent = markTicketSent(fresh(), { bookingId: "bk_107", organizerId: "u_org1", fileName: "ferry.pdf" }, NOW);
    expect(() => markTicketClaimed(sent, { bookingId: "bk_107", organizerId: "u_org2" }, NOW)).toThrow(/organizer/);
  });
});
