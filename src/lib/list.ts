import { useState } from "react";
import { manilaDate } from "@/lib/db/rules";

export type DateRange = "all" | "7d" | "30d" | "month";
export interface ListState {
  query: string;
  filters: Record<string, string>;
  date: DateRange;
  sort: { id: string; dir: "asc" | "desc" } | null;
  page: number;
}
export interface ListSpec<T> {
  searchText: (row: T) => string;
  filterValue?: Record<string, (row: T) => string>;
  sortValue?: Record<string, (row: T) => string | number>;
  /** ISO date or date-time the date filter reads. */
  dateOf?: (row: T) => string;
}
export const EMPTY_LIST: ListState = { query: "", filters: {}, date: "all", sort: null, page: 1 };

const DAY = 86_400_000;

function inRange(iso: string, range: DateRange, now: Date): boolean {
  if (range === "all") return true;
  const day = manilaDate(new Date(iso));
  if (range === "month") return day.slice(0, 7) === manilaDate(now).slice(0, 7);
  return day >= manilaDate(new Date(now.getTime() - (range === "7d" ? 7 : 30) * DAY));
}

function slice<T>(rows: T[], wanted: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, wanted), pages);
  return { shown: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pages };
}

/** Search, filter, date range, sort, then cut the page. A page past the end becomes the last one. */
export function applyList<T>(rows: T[], state: ListState, spec: ListSpec<T>, pageSize: number, now: Date) {
  const words = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const wanted = Object.entries(state.filters).filter(([, v]) => v !== "");
  const out = rows.filter((r) => {
    const text = spec.searchText(r).toLowerCase();
    return (
      words.every((w) => text.includes(w)) &&
      wanted.every(([id, v]) => spec.filterValue?.[id]?.(r) === v) &&
      (!spec.dateOf || inRange(spec.dateOf(r), state.date, now))
    );
  });
  const by = state.sort && spec.sortValue?.[state.sort.id];
  if (by && state.sort) {
    const flip = state.sort.dir === "desc" ? -1 : 1;
    out.sort((a, b) => {
      const x = by(a);
      const y = by(b);
      return flip * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)));
    });
  }
  return slice(out, state.page, pageSize);
}

/** Paging only, for card lists. */
export function usePaged<T>(rows: T[], pageSize: number) {
  const [wanted, setPage] = useState(1);
  return { ...slice(rows, wanted, pageSize), setPage };
}

/** The current copy of an opened row, or the one it was opened with if it has since left the list. */
export function freshRow<T>(rows: T[], rowId: (row: T) => string, opened: T): T {
  const id = rowId(opened);
  return rows.find((r) => rowId(r) === id) ?? opened;
}

/** Which row a pop-up shows. It stays rendered while closing, and follows the record while open. */
export function useRecordView<T>(rows: T[], rowId: (row: T) => string) {
  const [view, setView] = useState<{ row: T; open: boolean; action?: string } | null>(null);
  return {
    row: view ? freshRow(rows, rowId, view.row) : null,
    open: view?.open ?? false,
    action: view?.action,
    show: (row: T, action?: string) => setView({ row, open: true, action }),
    close: () => setView((v) => (v ? { ...v, open: false } : v)),
  };
}
