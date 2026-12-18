import { describe, expect, it } from "vitest";
import { approvePackage, cancelDeparture, cancelOverdueBooking, reconcile, rescheduleDeparture, respondToDateChange, savePackage } from "./actions";
import { GRACE_MS, HOLD_MS, canAnswerDateChange, canOrganizerCancelOverdue, canReschedule, endOfDay, graceEndsAt, isOverdue, startOfDay } from "./rules";
import { parseSaved } from "./migrate";
import { rescheduledListings } from "./phase5-selectors";
import { createSeed } from "./seed";
import { bookingView } from "./selectors";
import { RuleError, type Booking, type DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z"); // 10:00 in Manila, 2026-12-01
const fresh = () => createSeed(NOW);
const days = (d: number, from = NOW) => new Date(from.getTime() + d * 86_400_000);
const plus = (date: string, d: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + d * 86_400_000).toISOString().slice(0, 10);

const pkgOf = (s: DbState, id: string) => s.packages.find((p) => p.id === id)!;
const bookingOf = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;
const anaOn = (s: DbState, pkg: string): Booking => s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === pkg)!;

/** Moves a departure by `shift` days, as its own organizer. */
function move(s: DbState, packageId: string, shift: number, at = NOW, reason = "Typhoon"): DbState {
  const pkg = pkgOf(s, packageId);
  const c = pkg.content;
  return rescheduleDeparture(
    s,
    { packageId, organizerId: pkg.organizerId, startDate: plus(c.startDate, shift), endDate: plus(c.endDate, shift), reason },
    at,
  );
}
const answer = (s: DbState, b: Booking, accept: boolean, at = NOW) =>
  respondToDateChange(s, { bookingId: b.id, travelerId: b.travelerId, accept }, at);

describe("an open date change pauses the overdue balance", () => {
  it("is not overdue, sends no overdue notice and cannot be cancelled for it", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    expect(ana.plan).toBe("down_plus_balance");
    s = move(s, "pk_siargao", 30);
    const late = new Date(endOfDay(ana.balanceDueDate).getTime() + GRACE_MS + 60_000);
    const b = bookingOf(s, ana.id);
    const payments = s.payments.filter((p) => p.bookingId === ana.id);
    expect(isOverdue(b, payments, late)).toBe(false);

    const r = reconcile(s, late);
    expect(bookingOf(r, ana.id).overdueNotifiedAt).toBeUndefined();
    expect(r.notifications.some((n) => n.title === "Balance overdue")).toBe(false);
    expect(() => cancelOverdueBooking(s, { bookingId: ana.id, organizerId: "u_org1", reason: "Unpaid" }, late)).toThrow(/grace/i);
  });

  it("ends the pause on the new start day if nobody answered", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    const newStart = startOfDay(pkgOf(s, "pk_siargao").content.startDate);
    const b = bookingOf(s, ana.id);
    const payments = s.payments.filter((p) => p.bookingId === ana.id);
    expect(b.dateChange?.status).toBe("open");
    expect(newStart.getTime()).toBeGreaterThan(graceEndsAt(b).getTime());

    const justBefore = new Date(newStart.getTime() - 1);
    expect(isOverdue(b, payments, justBefore)).toBe(false);
    expect(canOrganizerCancelOverdue(b, payments, justBefore)).toBe(false);

    expect(isOverdue(b, payments, newStart)).toBe(true);
    expect(graceEndsAt(b).getTime()).toBe(endOfDay(b.balanceDueDate).getTime() + GRACE_MS);
    expect(canOrganizerCancelOverdue(b, payments, newStart)).toBe(true);
    const r = reconcile(s, newStart);
    expect(bookingOf(r, ana.id).overdueNotifiedAt).toBe(newStart.toISOString());
    const cancelled = cancelOverdueBooking(s, { bookingId: ana.id, organizerId: "u_org1", reason: "Unpaid" }, newStart);
    expect(bookingOf(cancelled, ana.id).status).toBe("cancelled");
  });

  it("an answered change behaves as before", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    s = answer(s, ana, true);
    const b = bookingOf(s, ana.id);
    expect(b.dateChange?.status).not.toBe("open");
    const payments = s.payments.filter((p) => p.bookingId === ana.id);
    const due = endOfDay(b.balanceDueDate);
    expect(isOverdue(b, payments, due)).toBe(false);
    expect(isOverdue(b, payments, new Date(due.getTime() + 1))).toBe(true);
    expect(canOrganizerCancelOverdue(b, payments, new Date(due.getTime() + GRACE_MS))).toBe(true);
  });
});

describe("accepting new dates", () => {
  it("moves the balance immediately and retains it on acceptance", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    expect(bookingOf(s, ana.id).balanceDueDate).toBe(plus(ana.balanceDueDate, 30));
    s = answer(s, ana, true);
    expect(bookingOf(s, ana.id).balanceDueDate).toBe(pkgOf(s, "pk_siargao").content.balanceDueDate);
  });

  it("never sets a balance due date earlier than today in Manila", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    // Moved earlier: the package's balance lands on 2026-12-10, which is past by the time Ana answers.
    s = move(s, "pk_siargao", -15);
    expect(pkgOf(s, "pk_siargao").content.balanceDueDate).toBe("2026-12-10");
    const at = new Date("2026-12-12T02:00:00Z");
    s = answer(s, ana, true, at);
    expect(bookingOf(s, ana.id).balanceDueDate).toBe("2026-12-12");
  });

  it("clears the overdue notice and the balance reminder so they can go out again", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    const b = bookingOf(s, ana.id);
    b.overdueNotifiedAt = NOW.toISOString();
    b.remindersSent = ["balance-3d", "trip-7d"];
    s = answer(s, ana, true);
    const after = bookingOf(s, ana.id);
    expect(after.overdueNotifiedAt).toBeUndefined();
    expect(after.remindersSent).toEqual(["trip-7d"]);
  });

  it("restarts a running hold for 24 hours, and leaves no hold as no hold", () => {
    let s = fresh();
    const pending = anaOn(s, "pk_sagada");
    expect(pending.holdExpiresAt).not.toBeNull();
    s = move(s, "pk_sagada", 30);
    const at = days(2); // the original hold has long passed
    s = answer(s, pending, true, at);
    expect(bookingOf(s, pending.id).status).toBe("awaiting_payment");
    expect(bookingOf(s, pending.id).holdExpiresAt).toBe(new Date(at.getTime() + HOLD_MS).toISOString());

    let t = fresh();
    const ana = anaOn(t, "pk_siargao");
    expect(ana.holdExpiresAt).toBeNull();
    t = move(t, "pk_siargao", 30);
    t = answer(t, ana, true);
    expect(bookingOf(t, ana.id).holdExpiresAt).toBeNull();
  });
});

describe("a hold waits for the date change answer, but not forever", () => {
  it("does not expire while the change is open and the new start day has not come", () => {
    let s = fresh();
    const pending = anaOn(s, "pk_sagada");
    s = move(s, "pk_sagada", 30);
    const newStart = pkgOf(s, "pk_sagada").content.startDate;
    const r = reconcile(s, new Date(startOfDay(newStart).getTime() - 1));
    expect(bookingOf(r, pending.id).status).toBe("awaiting_payment");
  });

  it("expires from the new start day if nobody answered", () => {
    let s = fresh();
    const pending = anaOn(s, "pk_sagada");
    s = move(s, "pk_sagada", 30);
    const newStart = pkgOf(s, "pk_sagada").content.startDate;
    const r = reconcile(s, startOfDay(newStart));
    expect(bookingOf(r, pending.id).status).toBe("expired");
  });

  it("shows no hold deadline to the traveler while the change is open", () => {
    let s = fresh();
    const pulag = anaOn(s, "pk_pulag");
    expect(pulag.status).toBe("awaiting_payment");
    expect(bookingView(s, pulag.id)!.holdDeadline).toBe(pulag.holdExpiresAt);
    s = move(s, "pk_pulag", 30);
    const v = bookingView(s, pulag.id)!;
    expect(v.nextAction.kind).toBe("respond_dates");
    expect(v.nextAction.deadline).toBeUndefined();
    expect(v.holdDeadline).toBeNull();
  });
});

describe("answering a date change closes when the new dates start", () => {
  for (const accept of [true, false]) {
    it(`refuses to ${accept ? "accept" : "decline"} from the new start day, and canAnswerDateChange agrees`, () => {
      let s = fresh();
      const ana = anaOn(s, "pk_siargao");
      expect(ana.status).toBe("confirmed");
      s = move(s, "pk_siargao", 30);
      const start = startOfDay(bookingOf(s, ana.id).dateChange!.newStart);
      const justBefore = new Date(start.getTime() - 1);

      expect(canAnswerDateChange(bookingOf(s, ana.id), justBefore)).toBe(true);
      expect(canAnswerDateChange(bookingOf(s, ana.id), start)).toBe(false);

      expect(() => answer(s, ana, accept, start)).toThrow(RuleError);
      expect(() => answer(s, ana, accept, start)).toThrow(/started/i);
      expect(() => answer(s, ana, accept, days(1, start))).toThrow(/started/i);
      expect(() => answer(s, ana, accept, justBefore)).not.toThrow();
    });
  }

  it("creates no refund when a late decline is refused", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    const start = startOfDay(bookingOf(s, ana.id).dateChange!.newStart);
    const refundsBefore = s.refunds.length;
    expect(() => answer(s, ana, false, start)).toThrow(RuleError);
    expect(s.refunds).toHaveLength(refundsBefore);
    expect(bookingOf(s, ana.id).status).toBe("confirmed");
    expect(bookingOf(s, ana.id).dateChange?.status).toBe("open");
  });

  it("a late decline cannot change an open refund", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = { ...s, refunds: [...s.refunds, { id: "rf_old", bookingId: ana.id, amount: 100, reason: "Change of plans", origin: "traveler", status: "approved", mandatory: true, requestedAt: NOW.toISOString() }] };
    s = move(s, "pk_siargao", 30);
    const start = startOfDay(bookingOf(s, ana.id).dateChange!.newStart);
    expect(() => answer(s, ana, false, days(1, start))).toThrow(/started/i);
    expect(s.refunds.find((r) => r.bookingId === ana.id)!).toMatchObject({ status: "approved", amount: 100 });
  });

  it("is false once the change was answered, or when there is none", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    expect(canAnswerDateChange(ana, NOW)).toBe(false);
    s = move(s, "pk_siargao", 30);
    s = answer(s, ana, true);
    expect(canAnswerDateChange(bookingOf(s, ana.id), NOW)).toBe(false);
  });
});

describe("an unanswered date change lapses when the new dates start", () => {
  const LAPSED_TRAVELER = "Date change closed";
  const LAPSED_ORGANIZER = "No answer to the new dates";

  it("reconcile closes it as lapsed from the start day, with a log entry and one notice each", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    const start = startOfDay(bookingOf(s, ana.id).dateChange!.newStart);

    const before = reconcile(s, new Date(start.getTime() - 1));
    expect(bookingOf(before, ana.id).dateChange?.status).toBe("open");

    const r = reconcile(s, start);
    const b = bookingOf(r, ana.id);
    expect(b.status).toBe("confirmed");
    expect(b.dateChange?.status).toBe("lapsed");
    expect(b.timeline.filter((e) => e.kind === "dates_lapsed")).toEqual([
      { kind: "dates_lapsed", actor: "system", at: start.toISOString(), note: `${b.dateChange!.newStart} to ${b.dateChange!.newEnd}` },
    ]);
    const org = pkgOf(s, "pk_siargao").organizerId;
    const lapseNotices = (st: DbState) => [
      ...st.notifications.filter((n) => n.userId === "u_ana" && n.title === LAPSED_TRAVELER),
      ...st.notifications.filter((n) => n.userId === org && n.title === LAPSED_ORGANIZER && n.body.includes(b.travelerNames[0])),
    ];
    expect(lapseNotices(r)).toHaveLength(2);

    const again = reconcile(r, days(1, start));
    expect(lapseNotices(again)).toHaveLength(2);
    expect(bookingOf(again, ana.id).timeline.filter((e) => e.kind === "dates_lapsed")).toHaveLength(1);
  });

  it("stops asking for an answer: no respond_dates, and payments are no longer paused", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    s = move(s, "pk_siargao", 30);
    const start = startOfDay(bookingOf(s, ana.id).dateChange!.newStart);
    const atStart = { ...s, demoOffsetMs: start.getTime() - Date.now() };
    expect(bookingView(s, ana.id)!.nextAction.kind).toBe("respond_dates");

    // Even before reconcile runs, the view no longer asks for an answer.
    expect(bookingView(atStart, ana.id)!.nextAction.kind).not.toBe("respond_dates");

    const r = reconcile(s, start);
    const v = bookingView({ ...r, demoOffsetMs: start.getTime() - Date.now() }, ana.id)!;
    expect(v.dateChange?.status).toBe("lapsed");
    expect(v.nextAction.kind).not.toBe("respond_dates");
    expect(v.nextRequired).not.toBeNull();
  });

  it("a hold that runs out at the start day expires, and the change lapses quietly", () => {
    let s = fresh();
    const pending = anaOn(s, "pk_sagada");
    s = move(s, "pk_sagada", 30);
    const start = startOfDay(bookingOf(s, pending.id).dateChange!.newStart);
    const r = reconcile(s, start);
    const b = bookingOf(r, pending.id);
    expect(b.status).toBe("expired");
    expect(b.dateChange?.status).toBe("lapsed");
    expect(b.timeline.some((e) => e.kind === "dates_lapsed")).toBe(false);
    // Only Ana's notices: other, still-active bookings on the trip do get theirs.
    expect(r.notifications.some((n) => n.userId === "u_ana" && n.title === LAPSED_TRAVELER)).toBe(false);
    expect(r.notifications.some((n) => n.title === LAPSED_ORGANIZER && n.body.includes(b.travelerNames[0]))).toBe(false);
  });

  it("saved data with a lapsed change loads", () => {
    let s = move(fresh(), "pk_siargao", 30);
    const ana = anaOn(s, "pk_siargao");
    s = reconcile(s, startOfDay(bookingOf(s, ana.id).dateChange!.newStart));
    const loaded = parseSaved(JSON.stringify(s));
    expect(loaded && bookingOf(loaded, ana.id).dateChange?.status).toBe("lapsed");
  });
});

describe("rescheduling closes when the trip starts", () => {
  it("refuses from the start day, and canReschedule agrees", () => {
    const s = fresh();
    const pkg = pkgOf(s, "pk_siargao");
    const start = startOfDay(pkg.content.startDate);
    const justBefore = new Date(start.getTime() - 1);
    expect(canReschedule(pkg, justBefore)).toBe(true);
    expect(canReschedule(pkg, start)).toBe(false);
    expect(() => move(s, "pk_siargao", 30, start)).toThrow(/started/i);
    expect(() => move(s, "pk_siargao", 30, justBefore)).not.toThrow();
  });
});

describe("rescheduling checks the dates are real dates", () => {
  const tryMove = (startDate: string, endDate: string) => {
    const s = fresh();
    return () => rescheduleDeparture(s, { packageId: "pk_siargao", organizerId: "u_org1", startDate, endDate, reason: "Typhoon" }, NOW);
  };

  it("refuses text that is not a date, and a day the calendar does not have", () => {
    expect(tryMove("x", "2027-03-05")).toThrow(RuleError);
    expect(tryMove("x", "2027-03-05")).toThrow("Pick valid dates.");
    expect(tryMove("2027-03-01", "x")).toThrow("Pick valid dates.");
    expect(tryMove("2027-02-30", "2027-03-05")).toThrow("Pick valid dates.");
    expect(tryMove("2027-02-25", "2027-02-30")).toThrow("Pick valid dates.");
    expect(tryMove("2027-2-25", "2027-03-05")).toThrow("Pick valid dates.");
    expect(tryMove("2027-02-25", "2027-03-01")).not.toThrow();
  });
});

describe("a date edit closes when the trip starts", () => {
  const edited = (s: DbState, shift: number) => {
    const c = structuredClone(pkgOf(s, "pk_siargao").content);
    return { ...c, startDate: plus(c.startDate, shift), endDate: plus(c.endDate, shift), balanceDueDate: plus(c.balanceDueDate, shift) };
  };

  it("savePackage refuses a date change on a started trip, but still takes other edits", () => {
    const s = fresh();
    const start = startOfDay(pkgOf(s, "pk_siargao").content.startDate);
    expect(() => savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: edited(s, 10) }, start)).toThrow(/started/i);
    const other = { ...structuredClone(pkgOf(s, "pk_siargao").content), meetingPoint: "Sayak Airport arrivals" };
    const ok = savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: other }, start);
    expect(pkgOf(ok, "pk_siargao").content.meetingPoint).toBe("Sayak Airport arrivals");
    const justBefore = new Date(start.getTime() - 1);
    expect(() => savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: edited(s, 10) }, justBefore)).toThrow(/balance due date/);
    const before = savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: edited(s, 40) }, justBefore);
    expect(pkgOf(before, "pk_siargao").pendingEdit?.startDate).toBe(plus(pkgOf(s, "pk_siargao").content.startDate, 40));
  });

  it("approvePackage refuses a waiting date change once the trip has started", () => {
    let s = fresh();
    const start = startOfDay(pkgOf(s, "pk_siargao").content.startDate);
    s = savePackage(s, { packageId: "pk_siargao", organizerId: "u_org1", content: edited(s, 10) }, NOW);
    expect(() => approvePackage(s, { adminId: "u_admin", packageId: "pk_siargao" }, start)).toThrow(/started/i);
    const ana = anaOn(s, "pk_siargao");
    expect(bookingOf(approvePackage(s, { adminId: "u_admin", packageId: "pk_siargao" }, NOW), ana.id).dateChange?.status).toBe("open");
  });
});

describe("moving a departure twice", () => {
  it("keeps the dates the traveler agreed to as old while the first change is still open", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    const original = structuredClone(pkgOf(s, "pk_siargao").content);
    s = move(s, "pk_siargao", 10);
    s = move(s, "pk_siargao", 10);
    const dc = bookingOf(s, ana.id).dateChange!;
    expect(dc).toMatchObject({ status: "open", oldStart: original.startDate, oldEnd: original.endDate, newStart: plus(original.startDate, 20), newEnd: plus(original.endDate, 20) });
  });

  it("uses the accepted dates as old after the traveler accepted the first move", () => {
    let s = fresh();
    const ana = anaOn(s, "pk_siargao");
    const original = structuredClone(pkgOf(s, "pk_siargao").content);
    s = move(s, "pk_siargao", 10);
    s = answer(s, ana, true);
    s = move(s, "pk_siargao", 10);
    const dc = bookingOf(s, ana.id).dateChange!;
    expect(dc).toMatchObject({ status: "open", oldStart: plus(original.startDate, 10), oldEnd: plus(original.endDate, 10), newStart: plus(original.startDate, 20) });
  });

  it("records each move on the package", () => {
    let s = fresh();
    const original = structuredClone(pkgOf(s, "pk_siargao").content);
    s = move(s, "pk_siargao", 10, NOW, "Typhoon");
    s = move(s, "pk_siargao", 5, days(1), "Road closed");
    const log = pkgOf(s, "pk_siargao").reschedules!;
    expect(log).toHaveLength(2);
    expect(log[0]).toEqual({
      at: NOW.toISOString(),
      oldStart: original.startDate,
      oldEnd: original.endDate,
      newStart: plus(original.startDate, 10),
      newEnd: plus(original.endDate, 10),
      reason: "Typhoon",
    });
    expect(log[1]).toMatchObject({ at: days(1).toISOString(), oldStart: plus(original.startDate, 10), newStart: plus(original.startDate, 15), reason: "Road closed" });
  });
});

describe("rescheduledListings (admin, read-only)", () => {
  it("is empty when no departure was moved", () => {
    expect(rescheduledListings(fresh())).toEqual([]);
  });

  it("lists each moved departure with its organizer, newest move first", () => {
    let s = fresh();
    s = move(s, "pk_siargao", 10, NOW, "Typhoon");
    s = move(s, "pk_sagada", 7, days(1), "Bus strike");
    s = move(s, "pk_siargao", 5, days(2), "Road closed");
    const rows = rescheduledListings(s);
    const brandOf = (id: string) => s.organizers.find((o) => o.userId === pkgOf(s, id).organizerId)!.brand;

    expect(rows.map((r) => r.packageId)).toEqual(["pk_siargao", "pk_sagada"]);
    expect(rows[0]).toMatchObject({ name: pkgOf(s, "pk_siargao").content.name, brand: brandOf("pk_siargao") });
    expect(rows[1]).toMatchObject({ name: pkgOf(s, "pk_sagada").content.name, brand: brandOf("pk_sagada") });
    expect(rows[0].moves.map((m) => m.reason)).toEqual(["Road closed", "Typhoon"]);
    expect(rows[1].moves).toHaveLength(1);
  });

  it("gives each row the package status, so a trip cancelled after a move says so", () => {
    let s = fresh();
    s = move(s, "pk_siargao", 10);
    s = move(s, "pk_sagada", 7, days(1));
    expect(rescheduledListings(s).map((r) => r.status)).toEqual(["published", "published"]);
    s = cancelDeparture(s, { packageId: "pk_siargao", organizerId: pkgOf(s, "pk_siargao").organizerId, reason: "Not enough joiners" }, days(2));
    const rows = rescheduledListings(s);
    expect(rows.find((r) => r.packageId === "pk_siargao")).toMatchObject({ status: "cancelled" });
    expect(rows.find((r) => r.packageId === "pk_siargao")!.moves).toHaveLength(1);
    expect(rows.find((r) => r.packageId === "pk_sagada")).toMatchObject({ status: "published" });
  });

  it("falls back to the organizer's name, then 'Former user', when records are gone", () => {
    let s = move(fresh(), "pk_siargao", 10);
    const orgId = pkgOf(s, "pk_siargao").organizerId;
    const name = s.users.find((u) => u.id === orgId)!.name;
    s = { ...s, organizers: s.organizers.filter((o) => o.userId !== orgId) };
    expect(rescheduledListings(s)[0].brand).toBe(name);
    s = { ...s, users: s.users.filter((u) => u.id !== orgId) };
    expect(rescheduledListings(s)[0].brand).toBe("Former user");
  });

  it("does not change the saved order of the package's log", () => {
    let s = fresh();
    s = move(s, "pk_siargao", 10, NOW, "Typhoon");
    s = move(s, "pk_siargao", 5, days(1), "Road closed");
    rescheduledListings(s);
    expect(pkgOf(s, "pk_siargao").reschedules!.map((m) => m.reason)).toEqual(["Typhoon", "Road closed"]);
  });
});
