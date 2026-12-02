import { describe, expect, it } from "vitest";
import { isYourTurn, yourTurnFirst } from "./booking-order";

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
