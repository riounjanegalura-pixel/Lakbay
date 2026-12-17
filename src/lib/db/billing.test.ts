import { describe, expect, it } from "vitest";
import { recordRefund, removeSendingAccount, saveSendingAccount } from "./actions";
import { createSeed } from "./seed";
import { RuleError } from "./types";

const NOW = new Date("2026-12-01T02:00:00Z");
const ADMIN = "u_admin";

describe("sending accounts", () => {
  it("only an admin can save one", () => {
    const s = createSeed(NOW);
    expect(() => saveSendingAccount(s, { actorId: "u_org1", kind: "gcash", name: "Lakbay", number: "0917 123 4567" })).toThrow(RuleError);
    expect(() => saveSendingAccount(s, { actorId: "u_ana", kind: "gcash", name: "Lakbay", number: "0917 123 4567" })).toThrow(RuleError);
  });

  it("stores a gcash number in 09 form and refuses a bad one", () => {
    const s = saveSendingAccount(createSeed(NOW), { actorId: ADMIN, kind: "gcash", name: "Lakbay GCash", number: "+63 917-123-4567" });
    expect(s.sendingAccounts).toEqual([expect.objectContaining({ kind: "gcash", name: "Lakbay GCash", number: "09171234567" })]);
    expect(() => saveSendingAccount(createSeed(NOW), { actorId: ADMIN, kind: "gcash", name: "x", number: "123" })).toThrow(RuleError);
  });

  it("a bank account needs a name and a number", () => {
    const s = createSeed(NOW);
    expect(() => saveSendingAccount(s, { actorId: ADMIN, kind: "bank", name: " ", number: "0012345" })).toThrow(RuleError);
    expect(() => saveSendingAccount(s, { actorId: ADMIN, kind: "bank", name: "BDO", number: " " })).toThrow(RuleError);
    expect(saveSendingAccount(s, { actorId: ADMIN, kind: "bank", name: "BDO", number: "0012345" }).sendingAccounts).toHaveLength(1);
  });

  it("removing works, and only for an admin", () => {
    const s = saveSendingAccount(createSeed(NOW), { actorId: ADMIN, kind: "bank", name: "BDO", number: "0012345" });
    const id = s.sendingAccounts![0].id;
    expect(() => removeSendingAccount(s, { actorId: "u_org1", id })).toThrow(RuleError);
    expect(removeSendingAccount(s, { actorId: ADMIN, id }).sendingAccounts).toEqual([]);
  });
});

describe("recordRefund with a sending account", () => {
  const open = () => {
    const s = createSeed(NOW);
    const b = s.bookings.find((x) => x.travelerId === "u_ana" && x.status === "confirmed")!;
    b.refundGcash = "09171234567";
    s.refunds.push({ id: "rf_t7", bookingId: b.id, amount: 500, reason: "Change of plans", origin: "traveler", status: "approved", mandatory: true, requestedAt: NOW.toISOString() });
    return saveSendingAccount(s, { actorId: ADMIN, kind: "gcash", name: "Lakbay GCash", number: "09170000000" });
  };

  it("keeps the account on the refund", () => {
    const s = open();
    const accountId = s.sendingAccounts![0].id;
    const out = recordRefund(s, { refundId: "rf_t7", actorId: ADMIN, reference: "REF1", accountId }, NOW);
    expect(out.refunds.find((r) => r.id === "rf_t7")!.accountId).toBe(accountId);
  });

  it("refuses an account that does not exist", () => {
    expect(() => recordRefund(open(), { refundId: "rf_t7", actorId: ADMIN, reference: "REF1", accountId: "nope" }, NOW)).toThrow(RuleError);
  });

  it("refuses an account from an organizer, who is not an admin", () => {
    const s = open();
    const b = s.bookings.find((x) => x.id === s.refunds.find((r) => r.id === "rf_t7")!.bookingId)!;
    b.release = { at: NOW.toISOString(), amount: 1000, cut: 100 };
    const accountId = s.sendingAccounts![0].id;
    const pkg = s.packages.find((p) => p.id === b.packageId)!;
    expect(() => recordRefund(s, { refundId: "rf_t7", actorId: pkg.organizerId, reference: "REF1", accountId }, NOW)).toThrow(RuleError);
    expect(recordRefund(s, { refundId: "rf_t7", actorId: pkg.organizerId, reference: "REF1" }, NOW).refunds.find((r) => r.id === "rf_t7")!.status).toBe("recorded");
  });
});
