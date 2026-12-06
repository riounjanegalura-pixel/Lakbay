import { describe, expect, it } from "vitest";
import { bookedPackageIds, homeAgenda, isYourTurn, yourTurnFirst } from "./booking-order";

const row = (id: string, kind: string, deadline?: string, status = "awaiting_payment") => ({
  id,
  booking: { status },
  nextAction: { kind, deadline },
});

describe("yourTurnFirst", () => {
  it("puts bookings waiting on the traveler first, soonest deadline first", () => {
    const rows = [
      row("sagada", "wait_organizer", "2026-12-03T08:00:00Z", "requested"),
      row("pulag-late", "pay", "2026-12-04T08:00:00Z"),
      row("pulag-soon", "reupload", "2026-12-02T20:00:00Z"),
      row("coron", "wait_verify"),
    ];
    expect(yourTurnFirst(rows).map((r) => r.id)).toEqual(["pulag-soon", "pulag-late", "sagada", "coron"]);
  });

  it("never treats a cancelled booking as the traveler's turn", () => {
    expect(isYourTurn(row("x", "pay", undefined, "cancelled"))).toBe(false);
  });

  it("orders deadlines by instant, not by text, when Z and +08:00 formats mix", () => {
    // 2026-12-05T23:59:59+08:00 is 2026-12-05T15:59:59Z, earlier than 2026-12-05T20:00:00Z,
    // although its text sorts after it.
    const rows = [
      row("upload-by-8pm-utc", "reupload", "2026-12-05T20:00:00.000Z"),
      row("balance-due-manila", "pay_balance", "2026-12-05T23:59:59+08:00"),
    ];
    expect(yourTurnFirst(rows).map((r) => r.id)).toEqual(["balance-due-manila", "upload-by-8pm-utc"]);
  });

  it("puts a traveler action with no deadline after every dated one", () => {
    const rows = [
      row("open", "pay"),
      row("far", "pay_balance", "2030-01-01T23:59:59+08:00"),
      row("near", "reupload", "2026-12-03T00:00:00.000Z"),
    ];
    expect(yourTurnFirst(rows).map((r) => r.id)).toEqual(["near", "far", "open"]);
  });

  it("keeps input order for equal deadlines and for undated rows", () => {
    const rows = [
      row("a", "pay"),
      row("b", "pay", "2026-12-05T15:59:59Z"),
      row("c", "pay"),
      row("d", "pay_balance", "2026-12-05T23:59:59+08:00"),
    ];
    expect(yourTurnFirst(rows).map((r) => r.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("never puts a cancelled or declined booking in the first group", () => {
    const rows = [
      row("cancelled", "pay", "2026-12-01T00:00:00Z", "cancelled"),
      row("declined", "reupload", "2026-12-01T00:00:00Z", "declined"),
      row("live", "pay", "2026-12-09T00:00:00Z"),
    ];
    expect(yourTurnFirst(rows).map((r) => r.id)).toEqual(["live", "cancelled", "declined"]);
  });

  it("treats a pay_balance row as the traveler's turn", () => {
    const balance = row("balance", "pay_balance", "2026-12-20T23:59:59+08:00", "confirmed");
    expect(isYourTurn(balance)).toBe(true);
    expect(yourTurnFirst([row("waiting", "wait_verify"), balance]).map((r) => r.id)).toEqual(["balance", "waiting"]);
  });
});

const agendaRow = (
  id: string,
  kind: string,
  waitingOn: "traveler" | "organizer" | "none",
  deadline?: string,
  status = "awaiting_payment",
) => ({ id, booking: { status }, nextAction: { kind, waitingOn, deadline } });

describe("homeAgenda", () => {
  it("picks the same next-up booking as the bookings list: the traveler's soonest deadline", () => {
    const rows = [
      agendaRow("siargao", "pay_balance", "traveler", "2026-12-21T23:59:59+08:00", "confirmed"),
      agendaRow("pulag", "pay", "traveler", "2026-12-04T18:51:00+08:00"),
      agendaRow("batanes", "reupload", "traveler", "2026-12-04T22:51:00+08:00"),
    ];
    expect(homeAgenda(rows).next?.id).toBe("pulag");
  });

  it("lists the other bookings waiting on the traveler, date changes and reviews included, soonest first", () => {
    const rows = [
      agendaRow("review", "review", "traveler", undefined, "completed"),
      agendaRow("siargao", "pay_balance", "traveler", "2026-12-21T23:59:59+08:00", "confirmed"),
      agendaRow("dates", "respond_dates", "traveler", undefined, "confirmed"),
      agendaRow("pulag", "pay", "traveler", "2026-12-04T18:51:00+08:00"),
    ];
    expect(homeAgenda(rows).yours.map((r) => r.id)).toEqual(["siargao", "review", "dates"]);
  });

  it("puts bookings waiting on the organizer in their own list", () => {
    const rows = [
      agendaRow("sagada", "wait_organizer", "organizer", "2026-12-04T23:51:00+08:00", "pending"),
      agendaRow("set", "ready", "none", undefined, "confirmed"),
    ];
    const a = homeAgenda(rows);
    expect(a.waiting.map((r) => r.id)).toEqual(["sagada"]);
    expect(a.next).toBeNull();
    expect(a.yours).toEqual([]);
  });

  it("has no next-up when only a date change or a review waits on the traveler", () => {
    const rows = [agendaRow("dates", "respond_dates", "traveler", undefined, "confirmed")];
    const a = homeAgenda(rows);
    expect(a.next).toBeNull();
    expect(a.yours.map((r) => r.id)).toEqual(["dates"]);
  });

  it("leaves out declined, expired and cancelled bookings", () => {
    const rows = [
      agendaRow("x", "find_trip", "none", undefined, "declined"),
      agendaRow("y", "refund_pending", "organizer", undefined, "cancelled"),
      agendaRow("z", "pay", "traveler", undefined, "expired"),
    ];
    expect(homeAgenda(rows)).toEqual({ next: null, yours: [], waiting: [] });
  });
});

describe("bookedPackageIds", () => {
  it("names the trips with an open booking, not ended ones", () => {
    const rows = [
      { booking: { status: "pending", packageId: "pulag" } },
      { booking: { status: "confirmed", packageId: "siargao" } },
      { booking: { status: "cancelled", packageId: "coron" } },
      { booking: { status: "expired", packageId: "elnido" } },
    ];
    expect([...bookedPackageIds(rows)].sort()).toEqual(["pulag", "siargao"]);
  });
});
