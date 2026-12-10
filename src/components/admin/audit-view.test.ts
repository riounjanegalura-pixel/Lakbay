import { describe, expect, it } from "vitest";
import type { AuditRow } from "@/lib/db/reporting";
import { auditTitle, pageList, recordHref, sameRecord } from "./audit-view";

describe("pageList", () => {
  it("lists every page when there are few", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("keeps first, last, current and neighbours, with an ellipsis for gaps", () => {
    expect(pageList(1, 20)).toEqual([1, 2, 3, 4, 5, "gap-end", 20]);
    expect(pageList(10, 20)).toEqual([1, "gap-start", 9, 10, 11, "gap-end", 20]);
    expect(pageList(20, 20)).toEqual([1, "gap-start", 16, 17, 18, 19, 20]);
  });
  it("is always seven slots past seven pages, so the controls do not shift", () => {
    for (let page = 1; page <= 12; page++) {
      const list = pageList(page, 12);
      expect(list).toHaveLength(7);
      for (const p of [1, 12, page - 1, page, page + 1]) if (p >= 1 && p <= 12) expect(list).toContain(p);
    }
  });
});

describe("auditTitle", () => {
  it("drops 'by the organizer', since the By column names who did it", () => {
    expect(auditTitle({ kind: "approved" })).toBe("Approved");
    expect(auditTitle({ kind: "declined" })).toBe("Declined");
  });
  it("leaves other titles and admin actions as they are", () => {
    expect(auditTitle({ kind: "requested" })).toBe("Request sent");
    expect(auditTitle("Approved a listing")).toBe("Approved a listing");
  });
});

const row = (over: Partial<AuditRow>): AuditRow => ({ at: "2027-01-01T00:00:00.000Z", who: "A", action: { kind: "requested" }, subject: "Trip", ...over });

describe("recordHref", () => {
  it("opens the booking page, at Payments for receipt and payment entries", () => {
    expect(recordHref(row({ record: "booking", ref: "bk_1" }))).toBe("/admin/bookings/bk_1");
    for (const kind of ["receipt_submitted", "receipt_verified", "receipt_rejected"] as const)
      expect(recordHref(row({ record: "booking", ref: "bk_1", action: { kind } }))).toBe("/admin/bookings/bk_1#payments");
  });
  it("leads other records to their admin page", () => {
    expect(recordHref(row({ record: "booking", ref: "bk_1", action: "Released a payout" }))).toBe("/admin/payouts");
    expect(recordHref(row({ record: "organizer", action: "Verified an organizer" }))).toBe("/admin/organizers");
    expect(recordHref(row({ record: "listing", action: "Approved a listing" }))).toBe("/admin/listings");
    expect(recordHref(row({ record: "report", action: "Resolved a report" }))).toBe("/admin/reports");
    expect(recordHref(row({ action: "Something new" }))).toBeNull();
  });
});

describe("sameRecord", () => {
  it("lists the other entries about the same record only", () => {
    const one = row({ record: "booking", ref: "bk_1" });
    const two = row({ record: "booking", ref: "bk_1", action: "Released a payout" });
    const other = row({ record: "booking", ref: "bk_2" });
    expect(sameRecord([one, two, other], one)).toEqual([two]);
  });
  it("does not group entries that have no reference", () => {
    const a = row({ record: "listing" });
    expect(sameRecord([a, row({ record: "listing" })], a)).toEqual([]);
  });
});

describe("sameRecord across renders", () => {
  it("leaves out the open entry even when the rows were rebuilt", () => {
    const one = row({ record: "booking", ref: "bk_1" });
    const two = row({ record: "booking", ref: "bk_1", action: { kind: "approved" } });
    expect(sameRecord([{ ...one, action: { kind: "requested" } }, two], one)).toEqual([two]);
  });
});
