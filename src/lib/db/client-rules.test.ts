import { describe, expect, it } from "vitest";
import { approveBooking, approvePackage, createReport, reconcile, removeTrip, resolveReport, setOrganizerSuspended, requestBooking, requestSwap, savePackage, submitReceipt, swapRefusal, verifyReceipt } from "./actions";
import { BALANCE_DAYS, balanceDueFor, bookingDown, bookingTotal, seatPrice, endOfDay, manilaDate, minimumStatus, startOfDay } from "./rules";
import { createSeed } from "./seed";
import { closeTrips, otherBookingsSameTrip, publishedTrips } from "./selectors";
import type { DbState } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const PKG = "pk_moalboal_free";
const day = (n: number) => manilaDate(new Date(NOW.getTime() + n * 86_400_000));

/** A published trip with no bookings, leaving `inDays` days from NOW. */
function setup(inDays = 60) {
  const s = createSeed(NOW);
  const src = s.packages.find((p) => p.id === "pk_siargao")!;
  const pkg = { ...structuredClone(src), id: PKG };
  pkg.content = { ...pkg.content, startDate: day(inDays), endDate: day(inDays + 2), balanceDueDate: day(inDays - 30), minSlots: 3 };
  s.packages.push(pkg);
  const ben = s.users.find((u) => u.email === "ben@example.test")!;
  return { s, pkg, c: pkg.content, ben, admin: s.users.find((u) => u.role === "admin")! };
}

function request(s: DbState, travelerId: string, over: Partial<Parameters<typeof requestBooking>[1]> = {}) {
  return requestBooking(
    s,
    { packageId: PKG, travelerId, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full", ...over },
    NOW,
  );
}

describe("booking rules", () => {
  it("booker under 18 is refused, a younger second joiner is not", () => {
    const { s, ben } = setup();
    const seventeen = "2008-12-02";
    expect(() => request(s, ben.id, { travelerBirthdates: [seventeen] })).toThrow(/18/);
    expect(() => request(s, ben.id, { travelerNames: ["Ben Lim", "Kid Lim"], travelerBirthdates: ["2008-12-01", seventeen] })).not.toThrow();
  });

  it("balance is due 30 days before departure, and a late booking pays in full", () => {
    expect(BALANCE_DAYS).toBe(30);
    const far = setup(60);
    const late = { ...far.c, balanceDueDate: day(55) };
    expect(balanceDueFor(late)).toBe(day(30));
    expect(balanceDueFor({ ...far.c, balanceDueDate: day(10) })).toBe(day(10));
    far.pkg.content = late;
    const r = request(far.s, far.ben.id, { plan: "down_plus_balance" });
    expect(r.state.bookings.find((b) => b.id === r.bookingId)!.balanceDueDate).toBe(day(30));
    const near = setup(20);
    expect(() => request(near.s, near.ben.id, { plan: "down_plus_balance" })).toThrow(/Pay in full/);
  });

  it("no approval from departure day", () => {
    const { s, pkg, c, ben } = setup();
    const r = request(s, ben.id);
    const b = r.state.bookings.find((x) => x.id === r.bookingId)!;
    b.holdExpiresAt = endOfDay(c.endDate).toISOString();
    const at = startOfDay(c.startDate);
    const input = { bookingId: b.id, organizerId: pkg.organizerId };
    expect(() => approveBooking(r.state, input, at)).toThrow(/departure/i);
    expect(() => approveBooking(r.state, input, new Date(at.getTime() - 1))).not.toThrow();
  });

  it("swap closes 3 days before", () => {
    const { s, c, ben } = setup();
    const r = request(s, ben.id);
    r.state.bookings.find((x) => x.id === r.bookingId)!.status = "confirmed";
    const last = new Date(endOfDay(c.startDate).getTime() - 3 * 86_400_000);
    expect(swapRefusal(r.state, r.bookingId, last)).toBeNull();
    expect(swapRefusal(r.state, r.bookingId, new Date(last.getTime() + 1))).toMatch(/3 days/);
  });

  it("only paid seats count toward the minimum", () => {
    const { s, pkg, ben } = setup();
    const r = request(s, ben.id);
    const taken = (x: DbState) => minimumStatus(pkg, x.bookings, x.payments).taken;
    expect(taken(r.state)).toBe(0);
    let next = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
    next = submitReceipt(next, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
    next = verifyReceipt(next, { paymentId: next.payments.at(-1)!.id, adminId: "u_admin", amountReceived: next.payments.find((q) => q.id === next.payments.at(-1)!.id)!.amount }, NOW);
    expect(taken(next)).toBe(1);
    const kept = structuredClone(r.state);
    Object.assign(kept.bookings.find((x) => x.id === r.bookingId)!, { status: "cancelled", seatsKept: true });
    expect(taken(kept)).toBe(1);
  });

  it.each(["savePackage", "approvePackage"])("a meeting point or call time change notifies once, live through %s", (path) => {
    const { s, pkg, ben, admin } = setup();
    let next = request(request(s, ben.id).state, ben.id).state;
    const before = next.notifications.filter((n) => n.userId === ben.id).length;
    const content = { ...pkg.content, meetingPoint: "New pier", callTime: "04:30", ...(path === "approvePackage" ? { pricePerSeat: pkg.content.pricePerSeat + 1 } : {}) };
    next = savePackage(next, { packageId: PKG, organizerId: pkg.organizerId, content }, NOW);
    if (path === "approvePackage") {
      expect(next.notifications.filter((n) => n.userId === ben.id)).toHaveLength(before);
      next = approvePackage(next, { adminId: admin.id, packageId: PKG }, NOW);
    }
    const mine = next.notifications.filter((n) => n.userId === ben.id);
    // Two active bookings: one notice each.
    expect(mine).toHaveLength(before + 2);
    expect(mine[0].body).toContain("New pier");
  });

  it("an unchecked receipt on departure day reminds each admin once", () => {
    const { s, pkg, c, ben, admin } = setup();
    const r = request(s, ben.id);
    let next = approveBooking(r.state, { bookingId: r.bookingId, organizerId: pkg.organizerId }, NOW);
    next = submitReceipt(next, { bookingId: r.bookingId, travelerId: ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
    next.bookings.find((x) => x.id === r.bookingId)!.holdExpiresAt = null;
    const count = (x: DbState) => x.notifications.filter((n) => n.userId === admin.id && n.title === "Receipt still unchecked").length;
    expect(count(reconcile(next, new Date(startOfDay(c.startDate).getTime() - 1)))).toBe(0);
    const once = reconcile(next, startOfDay(c.startDate));
    expect(count(once)).toBe(1);
    expect(count(reconcile(once, startOfDay(c.startDate)))).toBe(1);
  });
});

describe("same person and close trips", () => {
  /** The traveler holds one booking on another trip that runs from day `from` to day `to`. */
  function withOther(from: number, to: number) {
    const base = setup(60); // PKG runs day 60 to 62
    const other = { ...structuredClone(base.pkg), id: "pk_other" };
    other.content = { ...other.content, startDate: day(from), endDate: day(to), balanceDueDate: day(from - 30) };
    base.s.packages.push(other);
    base.s.bookings = base.s.bookings.filter((b) => b.travelerId !== base.ben.id);
    const r = requestBooking(base.s, { packageId: "pk_other", travelerId: base.ben.id, travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" }, NOW);
    return { ...base, s: r.state };
  }
  const listed = (x: ReturnType<typeof withOther>) => closeTrips(x.s, x.ben.id, PKG).map((t) => t.pkg.id);

  it.each([
    [63, 64, true], // starts the day after this one ends
    [65, 66, true], // 3 days after
    [66, 67, false], // 4 days after
    [61, 63, true], // overlaps
    [55, 57, true], // ends 3 days before this one starts
    [54, 56, false],
  ])("another trip from day %i to %i is close: %s", (from, to, close) => {
    expect(listed(withOther(from, to))).toEqual(close ? ["pk_other"] : []);
  });

  it("must be acknowledged", () => {
    const x = withOther(63, 64);
    expect(() => request(x.s, x.ben.id)).toThrow(/close/i);
    expect(() => request(x.s, x.ben.id, { acknowledgedCloseTrips: true })).not.toThrow();
  });

  it("a second booking of the same trip is the same person, not a close trip", () => {
    const { s, ben } = setup();
    s.bookings = s.bookings.filter((b) => b.travelerId !== ben.id);
    const a = request(s, ben.id);
    expect(closeTrips(a.state, ben.id, PKG)).toEqual([]);
    const b = request(a.state, ben.id);
    expect(otherBookingsSameTrip(b.state, a.bookingId).map((x) => x.id)).toEqual([b.bookingId]);
  });
});

describe("child and infant prices", () => {
  const family = (over: Partial<DbState["packages"][number]["content"]>) => {
    const x = setup(60);
    x.pkg.content = { ...x.pkg.content, pricePerSeat: 2000, downPaymentPerSeat: 1000, ...over };
    x.s.bookings = x.s.bookings.filter((b) => b.travelerId !== x.ben.id);
    const born = (age: number) => `${Number(day(60).slice(0, 4)) - age}-01-01`;
    const r = request(x.s, x.ben.id, { travelerNames: ["Ben Lim", "Kid Lim", "Baby Lim"], travelerBirthdates: [born(30), born(8), born(1)] });
    return { ...x, born, id: r.bookingId, s: r.state, b: r.state.bookings.find((b) => b.id === r.bookingId)! };
  };

  it("charges each seat by age on the start date", () => {
    const { b } = family({ childPricePerSeat: 1500, infantPricePerSeat: 500 });
    expect(bookingTotal(b)).toBe(4000);
    expect(bookingDown(b)).toBe(1000 + 1000 + 500);
  });

  it("charges the adult price when a price is not set", () => {
    expect(bookingTotal(family({ infantPricePerSeat: 500 }).b)).toBe(4500);
  });

  it("ages are taken on the start date", () => {
    const c = { ...setup(60).c, pricePerSeat: 2000, childPricePerSeat: 1500, infantPricePerSeat: 500 };
    const [y, md] = [Number(c.startDate.slice(0, 4)), c.startDate.slice(4)];
    expect(seatPrice(c, `${y - 3}${md}`)).toBe(1500);
    expect(seatPrice(c, `${y - 12}${md}`)).toBe(2000);
    expect(seatPrice(c, "")).toBe(2000);
  });

  it("refuses a swap into a different price band", () => {
    const x = family({ childPricePerSeat: 1500, infantPricePerSeat: 500 });
    x.b.status = "confirmed";
    const swap = (birthdate: string) => () => requestSwap(x.s, { bookingId: x.id, travelerId: x.ben.id, index: 1, name: "New Kid", birthdate }, NOW);
    expect(swap(x.born(30))).toThrow(/price/);
    expect(swap(x.born(9))).not.toThrow();
  });
});

describe("suspension, trip removal and report outcomes", () => {
  /** Ben holds a confirmed, fully paid booking on PKG. */
  function paid() {
    const x = setup(60);
    x.s.bookings = x.s.bookings.filter((b) => b.travelerId !== x.ben.id);
    const r = request(x.s, x.ben.id);
    let s = approveBooking(r.state, { bookingId: r.bookingId, organizerId: x.pkg.organizerId }, NOW);
    s = submitReceipt(s, { bookingId: r.bookingId, travelerId: x.ben.id, method: "gcash", referenceNumber: "REF1", receiptName: "r.png", receiptData: null }, NOW);
    s = verifyReceipt(s, { paymentId: s.payments.at(-1)!.id, adminId: "u_admin", amountReceived: s.payments.find((q) => q.id === s.payments.at(-1)!.id)!.amount }, NOW);
    return { ...x, s, id: r.bookingId, org: x.pkg.organizerId };
  }
  const suspend = (s: DbState, adminId: string, organizerId: string) => setOrganizerSuspended(s, { adminId, organizerId, suspended: true, reason: "Complaints" }, NOW);
  const booking = (s: DbState, id: string) => s.bookings.find((b) => b.id === id)!;

  it("a suspended organizer loses listings, requests and approvals but keeps confirmed bookings", () => {
    const x = paid();
    const waiting = request(x.s, x.ben.id);
    const s = suspend(waiting.state, x.admin.id, x.org);
    expect(publishedTrips(waiting.state).some((t) => t.pkg.organizerId === x.org)).toBe(true);
    expect(publishedTrips(s).some((t) => t.pkg.organizerId === x.org)).toBe(false);
    expect(() => request(s, x.ben.id)).toThrow(/suspended/);
    expect(() => approveBooking(s, { bookingId: waiting.bookingId, organizerId: x.org }, NOW)).toThrow(/suspended/);
    expect(booking(s, x.id).status).toBe("confirmed");
    const back = setOrganizerSuspended(s, { adminId: x.admin.id, organizerId: x.org, suspended: false, reason: "Cleared" }, NOW);
    expect(() => request(back, x.ben.id)).not.toThrow();
  });

  it("removing a trip cancels its bookings with full refunds", () => {
    const x = paid();
    const s = removeTrip(x.s, { adminId: x.admin.id, packageId: PKG, reason: "Unsafe boat" }, NOW);
    expect(s.packages.find((p) => p.id === PKG)!.status).toBe("cancelled");
    expect(booking(s, x.id)).toMatchObject({ status: "cancelled", cancelKind: "departure" });
    expect(s.refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: x.c.pricePerSeat, status: "organizer_approved" });
  });

  const disputed = () => {
    const x = paid();
    const s = createReport(x.s, { reporterId: x.ben.id, bookingId: x.id, reason: "The boat never showed up." }, NOW);
    return { ...x, s, reportId: s.reports[0].id };
  };
  const resolve = (x: ReturnType<typeof disputed>, outcome: "refund" | "warn" | "suspend", adminId = x.admin.id) =>
    resolveReport(x.s, { adminId, reportId: x.reportId, resolution: "Upheld.", outcome }, NOW);

  it("a refund outcome opens a refund of what is not yet refunded", () => {
    const x = disputed();
    expect(resolve(x, "refund").refunds.find((r) => r.bookingId === x.id)).toMatchObject({ amount: x.c.pricePerSeat, status: "organizer_approved" });
  });

  it("warn tells the organizer, suspend suspends them", () => {
    const x = disputed();
    expect(resolve(x, "warn").notifications.some((n) => n.userId === x.org && n.title === "Warning from Lakbay")).toBe(true);
    expect(resolve(x, "suspend").organizers.find((o) => o.userId === x.org)!.suspended?.reason).toBe("Upheld.");
  });

  it("only an admin can do any of it", () => {
    const x = disputed();
    expect(() => suspend(x.s, x.ben.id, x.org)).toThrow(/administrator/i);
    expect(() => removeTrip(x.s, { adminId: x.org, packageId: PKG, reason: "x" }, NOW)).toThrow(/administrator/i);
    expect(() => resolve(x, "suspend", x.org)).toThrow(/administrator/i);
  });
});
