import { describe, expect, it } from "vitest";
import { EMPTY_LIST, applyList, freshRow, type ListSpec } from "./list";

interface Row { n: number; name: string; status: string; trip: string; at: string }
const now = new Date("2026-12-10T04:00:00Z"); // 12:00 in Manila
const row = (n: number, more: Partial<Row> = {}): Row => ({ n, name: `Row ${n}`, status: "open", trip: "Siargao", at: "2026-12-10T01:00:00Z", ...more });
const rows = Array.from({ length: 23 }, (_, i) => row(i + 1));
const spec: ListSpec<Row> = {
  searchText: (r) => `${r.name} ${r.trip}`,
  filterValue: { status: (r) => r.status, trip: (r) => r.trip },
  sortValue: { n: (r) => r.n },
  dateOf: (r) => r.at,
};
const ns = (out: { shown: Row[] }) => out.shown.map((r) => r.n);

describe("applyList", () => {
  it("cuts the asked page", () => {
    const out = applyList(rows, { ...EMPTY_LIST, page: 3 }, spec, 10, now);
    expect(ns(out)).toEqual([21, 22, 23]);
    expect(out).toMatchObject({ total: 23, page: 3, pages: 3 });
  });
  it("clamps to the last page when rows go away", () => {
    expect(applyList(rows.slice(0, 20), { ...EMPTY_LIST, page: 3 }, spec, 10, now).page).toBe(2);
  });
  it("has one empty page when nothing matches", () => {
    expect(applyList(rows, { ...EMPTY_LIST, query: "zzz" }, spec, 10, now)).toMatchObject({ total: 0, page: 1, pages: 1 });
  });
  it("needs every word, in any case", () => {
    const list = [row(1, { name: "Ana Reyes" }), row(2, { name: "Ana Cruz" })];
    expect(ns(applyList(list, { ...EMPTY_LIST, query: "REYES ana" }, spec, 10, now))).toEqual([1]);
  });
  it("combines two filters and ignores an empty one", () => {
    const list = [row(1, { status: "sent" }), row(2, { status: "sent", trip: "Coron" }), row(3)];
    expect(ns(applyList(list, { ...EMPTY_LIST, filters: { status: "sent", trip: "Coron" } }, spec, 10, now))).toEqual([2]);
    expect(ns(applyList(list, { ...EMPTY_LIST, filters: { status: "" } }, spec, 10, now))).toEqual([1, 2, 3]);
  });
  it("counts 7 days back on the Manila calendar", () => {
    const list = [row(1, { at: "2026-12-03T02:00:00Z" }), row(2, { at: "2026-12-02T02:00:00Z" })];
    expect(ns(applyList(list, { ...EMPTY_LIST, date: "7d" }, spec, 10, now))).toEqual([1]);
  });
  it("keeps only this Manila month", () => {
    const list = [row(1, { at: "2026-11-30T17:00:00Z" }), row(2, { at: "2026-11-30T15:00:00Z" })];
    expect(ns(applyList(list, { ...EMPTY_LIST, date: "month" }, spec, 10, now))).toEqual([1]);
  });
  it("sorts both ways without touching the input", () => {
    const list = [row(2), row(1), row(3)];
    expect(ns(applyList(list, { ...EMPTY_LIST, sort: { id: "n", dir: "desc" } }, spec, 10, now))).toEqual([3, 2, 1]);
    expect(ns(applyList(list, { ...EMPTY_LIST, sort: { id: "n", dir: "asc" } }, spec, 10, now))).toEqual([1, 2, 3]);
    expect(list.map((r) => r.n)).toEqual([2, 1, 3]);
  });
});

describe("freshRow (the record behind an open pop-up)", () => {
  const id = (r: Row) => String(r.n);
  it("follows the record as it changes", () => {
    expect(freshRow([row(1, { status: "sent" })], id, row(1)).status).toBe("sent");
  });
  it("keeps the last copy when the record leaves the list", () => {
    expect(freshRow([row(2)], id, row(1)).name).toBe("Row 1");
  });
});
