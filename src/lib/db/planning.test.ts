import { describe, expect, it } from "vitest";
import { addChecklistItem, removeChecklistItem, requestBooking, setChecklistItem, toggleSavedTrip } from "./actions";
import { ageOn, checklistOf, manifest, moneySummary, savedTrips, savedTripIds, toCsv } from "./planning";
import { missingForPublish } from "./rules";
import { createSeed } from "./seed";
import type { DbState } from "./types";

const seed = () => createSeed();
const siargao = (s: DbState) => s.bookings.find((b) => b.travelerId === "u_ana" && b.packageId === "pk_siargao")!;
const organizerOfSiargao = (s: DbState) => s.packages.find((p) => p.id === "pk_siargao")!.organizerId;

describe("passenger list", () => {
  it("lists confirmed seats only, with the balance once per booking", () => {
    const s = seed();
    const { rows, totalBalance } = manifest(s, "pk_siargao");
    expect(rows.map((r) => r.name)).toEqual(["Ana Reyes", "Mark Reyes", "Cara Dizon", "Dan Dizon", "Eli Dizon"]);
    expect(rows.map((r) => r.no)).toEqual([1, 2, 3, 4, 5]);
    const c = s.packages.find((p) => p.id === "pk_siargao")!.content;
    const owed = (c.pricePerSeat - c.downPaymentPerSeat) * 2;
    expect(rows[0].balance).toBe(owed);
    expect(rows[1].balance).toBeNull();
    expect(totalBalance).toBe(owed);
    expect(rows[0].emergencyName).toBe("Rosa Reyes");
  });

  it("counts requests and unpaid approvals without listing them", () => {
    const { rows, unconfirmedSeats } = manifest(seed(), "pk_sagada");
    expect(rows.map((r) => r.name)).toEqual(["Ben Lim", "Ria Lim"]);
    expect(unconfirmedSeats).toBe(2);
  });

  it("works out age on the trip date", () => {
    expect(ageOn("2000-05-10", "2026-05-09")).toBe(25);
    expect(ageOn("2000-05-10", "2026-05-10")).toBe(26);
    expect(ageOn(undefined, "2026-05-10")).toBeNull();
  });

  it("keeps CSV cells from running as spreadsheet formulas", () => {
    expect(toCsv([["=HYPERLINK(1)", 'Ana "A", Reyes', -5]])).toBe(`'=HYPERLINK(1),"Ana ""A"", Reyes",-5`);
  });
});

describe("money totals", () => {
  it("adds verified payments and confirmed balances, and moves refunds as they are handled", () => {
    const s = seed();
    const org = organizerOfSiargao(s);
    const before = moneySummary(s, org);
    expect(before.collected).toBeGreaterThan(0);
    expect(before.toCollect).toBeGreaterThan(0);
    expect(before.toRefund).toBe(0);

    const b = siargao(s);
    const refund = { id: "rf_x", bookingId: b.id, amount: 1000, reason: "r", origin: "traveler" as const, requestedAt: s.seededAt };
    expect(moneySummary({ ...s, refunds: [{ ...refund, status: "requested" }] }, org).refundsToDecide).toBe(1000);
    // Lakbay sends it while it holds the money; the organizer only once the booking was released to them.
    expect(moneySummary({ ...s, refunds: [{ ...refund, status: "approved" }] }, org).toRefund).toBe(0);
    const released = s.bookings.map((x) => (x.id === b.id ? { ...x, release: { at: s.seededAt, amount: 900, cut: 100 } } : x));
    expect(moneySummary({ ...s, bookings: released, refunds: [{ ...refund, status: "approved" }] }, org).toRefund).toBe(1000);
    expect(moneySummary({ ...s, refunds: [{ ...refund, status: "recorded" }] }, org).collected).toBe(before.collected - 1000);
  });
});

describe("saved trips", () => {
  it("saves, unsaves and separates trips that are no longer open", () => {
    let s = toggleSavedTrip(seed(), { userId: "u_ana", packageId: "pk_siargao" });
    s = toggleSavedTrip(s, { userId: "u_ana", packageId: "pk_sagada" });
    expect(savedTripIds(s, "u_ana")).toEqual(["pk_sagada", "pk_siargao"]);
    s = { ...s, packages: s.packages.map((p) => (p.id === "pk_sagada" ? { ...p, status: "cancelled" as const } : p)) };
    expect(savedTrips(s, "u_ana").open.map((t) => t.pkg.id)).toEqual(["pk_siargao"]);
    expect(savedTrips(s, "u_ana").gone.map((t) => t.pkg.id)).toEqual(["pk_sagada"]);
    s = toggleSavedTrip(s, { userId: "u_ana", packageId: "pk_sagada" });
    expect(savedTripIds(s, "u_ana")).toEqual(["pk_siargao"]);
  });

  it("lists open trips by soonest departure, not by the order they were saved", () => {
    let s = seed();
    for (const id of ["pk_siargao", "pk_sagada", "pk_pulag"]) s = toggleSavedTrip(s, { userId: "u_ana", packageId: id });
    const starts = savedTrips(s, "u_ana").open.map((t) => t.c.startDate);
    expect(starts).toEqual([...starts].sort());
  });

  it("is for travelers", () => {
    const s = seed();
    expect(() => toggleSavedTrip(s, { userId: organizerOfSiargao(s), packageId: "pk_siargao" })).toThrow("Only travelers");
  });
});

describe("trip checklist", () => {
  it("builds items from the package and keeps the traveler's ticks and reminders", () => {
    let s = seed();
    const id = siargao(s).id;
    const c = s.packages.find((p) => p.id === "pk_siargao")!.content;
    const who = { bookingId: id, travelerId: "u_ana" };
    s = addChecklistItem(s, { ...who, text: "  Withdraw cash  " });
    s = setChecklistItem(s, { ...who, key: "bring:Valid ID", done: true });
    const items = checklistOf(siargao(s), c);
    expect(items.find((i) => i.key === "bring:Valid ID")?.done).toBe(true);
    expect(items.filter((i) => i.group === "budget")).toHaveLength(c.exclusions.length);
    const own = items.find((i) => i.group === "own")!;
    expect(own.text).toBe("Withdraw cash");
    s = removeChecklistItem(s, { ...who, id: own.key.slice(4) });
    expect(checklistOf(siargao(s), c).some((i) => i.group === "own")).toBe(false);
  });

  it("belongs to the traveler who booked", () => {
    const s = seed();
    expect(() => addChecklistItem(s, { bookingId: siargao(s).id, travelerId: "u_ben", text: "x" })).toThrow("another account");
  });
});

describe("new package and booking fields", () => {
  it("stores the emergency contact and refuses an incomplete one", () => {
    const s = seed();
    const input = { packageId: "pk_siargao", travelerId: "u_ben", travelerNames: ["Ben Lim"], travelerBirthdates: ["1995-04-12"], plan: "full" as const };
    const r = requestBooking(s, { ...input, emergencyContact: { name: " Lita Lim ", phone: "0917 555 0142" } });
    expect(r.state.bookings.find((b) => b.id === r.bookingId)?.emergencyContact).toEqual({ name: "Lita Lim", phone: "0917 555 0142" });
    expect(() => requestBooking(s, { ...input, emergencyContact: { name: "L", phone: "+63 917 555 0142" } })).toThrow("emergency contact");
    expect(() => requestBooking(s, { ...input, emergencyContact: { name: "Lita", phone: "12" } })).toThrow("mobile number");
  });

  it("checks call time and extra expenses before publishing", () => {
    const c = seed().packages.find((p) => p.id === "pk_siargao")!.content;
    expect(missingForPublish(c)).toEqual([]);
    expect(missingForPublish({ ...c, callTime: "25:00", extraCostPerSeat: -1 })).toHaveLength(2);
  });
});
