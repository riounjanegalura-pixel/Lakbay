import { describe, expect, it } from "vitest";
import { creditUsed } from "./rules";
import type { Payment } from "./types";

const payment = (extra: Partial<Payment>): Payment => ({
  id: "pay_1",
  bookingId: "bk_1",
  kind: "full",
  amount: 10000,
  method: "fund",
  receiptName: "Lakbay credit",
  receiptData: null,
  status: "verified",
  submittedAt: "2026-12-01T02:00:00.000Z",
  ...extra,
});

describe("creditUsed", () => {
  it("is the credit a booking was paid with", () => {
    expect(creditUsed([payment({})], "bk_1")).toBe(10000);
  });

  it("is 0 for a GCash-only booking", () => {
    expect(creditUsed([payment({ method: "gcash" })], "bk_1")).toBe(0);
  });

  it("counts two credits together", () => {
    expect(creditUsed([payment({}), payment({ id: "pay_2", amount: 500 })], "bk_1")).toBe(10500);
  });

  it("leaves out unverified payments and other bookings", () => {
    expect(creditUsed([payment({ status: "rejected" }), payment({ bookingId: "bk_2" })], "bk_1")).toBe(0);
  });
});
