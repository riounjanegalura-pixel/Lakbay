import { describe, expect, it } from "vitest";
import { cancelDeparture, reconcile, releasePayout, releaseSeat, requestBooking, submitReceipt, verifyReceipt } from "./actions";
import { LAKBAY_CUT, canRelease, endOfDay, manilaDate, nextRequiredPayment, releaseDate } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const PKG = "pk_money";
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** Ben's approved booking on a ₱2,000 trip (₱1,000 down) leaving in 60 days. */
function setup(over: { refundable?: boolean; refundDaysBefore?: number; plan?: "full" | "down_plus_balance" } = {}) {
  const s = createSeed(NOW);
  const pkg = { ...structuredClone(s.packages.find((p) => p.id === "pk_siargao")!), id: PKG };
  pkg.content = {
    ...pkg.content, startDate: day(60), endDate: day(62), balanceDueDate: day(30), pricePerSeat: 2000, downPaymentPerSeat: 1000,
    refundable: over.refundable, refundDaysBefore: over.refundDaysBefore,
  };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  const admin = s.users.find((u) => u.role === "admin")!;
  s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
  const r = requestBooking(s, { packageId: PKG, travelerId: ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: over.plan ?? "down_plus_balance" }, NOW);
  const state = r.state;
  return { s: state, id: r.bookingId, ben, admin, org: pkg.organizerId };
}
type X = ReturnType<typeof setup>;
const booking = (x: X, s: DbState) => s.bookings.find((b) => b.id === x.id)!;
const send = (x: X, s: DbState) =>
  submitReceipt(s, { bookingId: x.id, travelerId: x.ben.id, method: "gcash", referenceNumber: `REF123-${s.payments.length}`, receiptName: "r.png", receiptData: null }, NOW);
const verify = (x: X, s: DbState, amountReceived: number, adminId = x.admin.id) => verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId, amountReceived }, NOW);
/** Sends and verifies each amount in turn. */
const pay = (x: X, ...amounts: number[]) => amounts.reduce((s, a) => verify(x, send(x, s), a), x.s);
const afterRelease = (x: X, s: DbState) => new Date(endOfDay(releaseDate(booking(x, s), s.packages.find((p) => p.id === PKG)!.content)).getTime() + 1);
const release = (x: X, s: DbState, at = afterRelease(x, s), adminId = x.admin.id) => releasePayout(s, { adminId, bookingId: x.id }, at);

describe("Lakbay checks receipts", () => {
  it("needs a reference number", () => {
    const x = setup();
    expect(() => submitReceipt(x.s, { bookingId: x.id, travelerId: x.ben.id, method: "gcash", referenceNumber: " ", receiptName: "r.png", receiptData: null }, NOW)).toThrow(/reference/i);
  });

  it("only the admin can verify", () => {
    const x = setup();
    const s = send(x, x.s);
    expect(() => verify(x, s, 1000, x.org)).toThrow(/administrator/i);
    expect(booking(x, verify(x, s, 1000)).status).toBe("confirmed");
  });

  it("an underpayment waits for the rest, then confirms once", () => {
    const x = setup();
    const short = pay(x, 700);
    expect(short.payments.at(-1)!.amount).toBe(700);
    expect(booking(x, short).status).toBe("awaiting_payment");
    expect(booking(x, short).holdExpiresAt).toBe(new Date(NOW.getTime() + 86_400_000).toISOString());
    expect(nextRequiredPayment(booking(x, short), short.payments)).toEqual({ kind: "down", amount: 300 });
    const done = verify(x, send(x, short), 300);
    expect(booking(x, done).status).toBe("confirmed");
    expect(booking(x, done).timeline.filter((e) => e.kind === "receipt_verified")).toHaveLength(2);
    expect(done.notifications.filter((n) => n.userId === x.ben.id && n.title === "Booking confirmed")).toHaveLength(1);
  });

  it("refuses an amount above what was asked, or nothing", () => {
    const x = setup();
    const s = send(x, x.s);
    expect(() => verify(x, s, 1200)).toThrow(/1,000/);
    expect(() => verify(x, s, 0)).toThrow();
  });

  it("a part payment left unfinished is refunded in full when the hold ends", () => {
    const x = setup();
    const s = reconcile(pay(x, 700), new Date(NOW.getTime() + 25 * 3_600_000));
    expect(booking(x, s).status).toBe("expired");
    expect(s.refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: 700, status: "approved" });
  });
});

describe("release to the organizer", () => {
  it("waits for the later of the balance date and the refund window", () => {
    const at = (over: Parameters<typeof setup>[0]) => {
      const x = setup(over);
      return releaseDate(booking(x, x.s), x.s.packages.find((p) => p.id === PKG)!.content);
    };
    expect(at({ refundDaysBefore: 14 })).toBe(day(52));
    expect(at({ refundDaysBefore: 3 })).toBe(day(57));
    expect(at({ refundDaysBefore: 45 })).toBe(day(52));
    expect(at({})).toBe(day(59));
    expect(at({ refundable: false })).toBe(day(52));
  });

  it("moves the seven-day payout cutoff with the departure but keeps the original refund deadline", () => {
    const x = setup({ refundDaysBefore: 14 });
    const b = booking(x, x.s);
    const content = x.s.packages.find((p) => p.id === PKG)!.content;
    for (const [start, blockedThrough] of [[75, 67], [50, 46]]) {
      const dateChange = {
        oldStart: day(60), oldEnd: day(63), newStart: day(start), newEnd: day(start + 3),
        offeredAt: NOW.toISOString(), status: "accepted" as const,
      };
      expect(releaseDate({ ...b, dateChange }, { ...content, startDate: day(start) })).toBe(day(blockedThrough));
    }
  });

  it("happens once, after that date, minus 10%", () => {
    const x = setup({ refundDaysBefore: 14, plan: "full" });
    const s = pay(x, 2000);
    const early = endOfDay(day(52));
    expect(canRelease(s, x.id, new Date(early.getTime() + 1))).toBe(true);
    expect(canRelease(s, x.id, early)).toBe(false);
    expect(() => release(x, s, early)).toThrow();
    expect(() => release(x, s, afterRelease(x, s), x.org)).toThrow(/administrator/i);
    const done = release(x, s);
    expect(LAKBAY_CUT).toBe(0.1);
    expect(booking(x, done).release).toMatchObject({ amount: 1800, cut: 200 });
    expect(() => release(x, done)).toThrow(/already/);
  });

  it("is refused while an active booking is not fully paid or has an open refund", () => {
    const x = setup({ refundDaysBefore: 14 });
    expect(canRelease(pay(x, 1000), x.id, new Date(NOW.getTime() + 50 * 86_400_000))).toBe(false);
    const paid = pay(x, 1000, 1000);
    const asked = { ...paid, refunds: [...paid.refunds, { id: "rf_open", bookingId: x.id, amount: 900, reason: "Cannot go", origin: "traveler" as const, status: "approved" as const, mandatory: true, requestedAt: NOW.toISOString() }] };
    expect(() => release(x, asked)).toThrow(/refund/);
  });

  it("releases money a cancelled booking kept, and nothing when it all goes back", () => {
    const x = setup({ refundable: false, plan: "full" });
    const gaveUp = releaseSeat(pay(x, 2000), { bookingId: x.id, travelerId: x.ben.id }, NOW);
    expect(booking(x, release(x, gaveUp)).release).toMatchObject({ amount: 1800, cut: 200 });
    const off = cancelDeparture(pay(x, 2000), { packageId: PKG, organizerId: x.org, reason: "Boat broke" }, NOW);
    expect(canRelease(off, x.id, new Date(NOW.getTime() + 50 * 86_400_000))).toBe(false);
  });
});
