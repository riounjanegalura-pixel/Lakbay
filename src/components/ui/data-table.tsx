"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/shadcn/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/shadcn/table";
import { EMPTY_LIST, applyList, type DateRange, type ListSpec, type ListState } from "@/lib/list";
import { Button } from "./button";
import { cx } from "./cx";
import { Icon, type IconName } from "./icon";
import { Pager } from "./pager";

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  width?: string;
  /** How the cell reads on a phone: the row's heading, a labelled line (default) or not at all. */
  phone?: "title" | "line" | "hide";
  /** Header sorts (needs spec.sortValue[id]). */
  sort?: boolean;
  /** Header filters (needs spec.filterValue[id]). */
  filter?: boolean;
}

export interface RowAction<T> {
  id: string;
  /** Named for the row, so a screen reader hears whose row the icon acts on. */
  label: (row: T) => string;
  icon: IconName;
  show?: (row: T) => boolean;
}

const DATES: [DateRange, string][] = [
  ["all", "Any date"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["month", "This month"],
];

/**
 * A searchable, filterable, sortable table with 10 rows a page. Clicking a row, or one of its action
 * icons, opens it; nothing is changed from the table itself. Below 768px the rows stack.
 */
export function DataTable<T>({
  label,
  noun,
  rows,
  rowId,
  columns,
  spec,
  now,
  filterLabels,
  dateLabel = "Date",
  actions = [],
  needsAttention,
  onOpen,
  empty,
  pageSize = 10,
}: {
  label: string;
  noun: string;
  rows: T[];
  rowId: (row: T) => string;
  columns: Column<T>[];
  spec: ListSpec<T>;
  now: Date;
  /** Names for filters that have no column of the same id. */
  filterLabels?: Record<string, string>;
  dateLabel?: string;
  actions?: RowAction<T>[];
  needsAttention?: (row: T) => boolean;
  onOpen: (row: T, actionId?: string) => void;
  empty: ReactNode;
  pageSize?: number;
}) {
  const [state, setState] = useState<ListState>(EMPTY_LIST);
  // Anything that changes which rows show goes back to the first page.
  const change = (next: Partial<ListState>) => setState((s) => ({ ...s, page: 1, ...next }));
  const out = applyList(rows, state, spec, pageSize, now);

  if (rows.length === 0) return <>{empty}</>;

  const filters = Object.entries(spec.filterValue ?? {}).map(([id, value]) => ({
    id,
    name: filterLabels?.[id] ?? columns.find((c) => c.id === id)?.header ?? id,
    options: [...new Set(rows.map(value))].sort((a, b) => a.localeCompare(b)),
    value: state.filters[id] ?? "",
  }));
  const pick = (id: string, v: string) => change({ filters: { ...state.filters, [id]: v } });
  const filtered = state.query !== "" || state.date !== "all" || filters.some((f) => f.value !== "");
  const clear = () => setState({ ...EMPTY_LIST, sort: state.sort });

  const sortBy = (id: string) =>
    change({ sort: state.sort?.id !== id ? { id, dir: "asc" } : state.sort.dir === "asc" ? { id, dir: "desc" } : null });

  const rowClick = (e: MouseEvent, row: T) => {
    if (!(e.target as HTMLElement).closest("a,button,input,select,label")) onOpen(row);
  };

  return (
    <div className="dtable-wrap">
      <div className="mb-3 flex flex-wrap items-end gap-3" role="search" aria-label={`Filter ${label}`}>
        <label className="min-w-48 flex-1 sm:max-w-80">
          <span className="field-label">Search</span>
          <input type="search" className="control" value={state.query} onChange={(e) => change({ query: e.target.value })} />
        </label>
        {filters.map((f) => (
          <label key={f.id} className="min-w-36">
            <span className="field-label">{f.name}</span>
            <select className="control" value={f.value} onChange={(e) => pick(f.id, e.target.value)}>
              <option value="">All</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
        ))}
        {spec.dateOf ? (
          <label className="min-w-36">
            <span className="field-label">{dateLabel}</span>
            <select className="control" value={state.date} onChange={(e) => change({ date: e.target.value as DateRange })}>
              {DATES.map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {filtered ? (
          <Button variant="quiet" onClick={clear}>
            Clear filters
          </Button>
        ) : null}
      </div>

      {out.total === 0 ? (
        <div className="rounded-lg border border-dashed border-line-2 px-4 py-10 text-center text-ink-2">
          <p>No matches.</p>
          <Button variant="secondary" className="mt-3" onClick={clear}>
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="dtable-box">
          <Table className="dtable" aria-label={label}>
            <TableHeader>
              <TableRow>
                {columns.map((c) => {
                  const sorted = state.sort?.id === c.id ? state.sort.dir : null;
                  const f = c.filter ? filters.find((x) => x.id === c.id) : undefined;
                  return (
                    <TableHead key={c.id} scope="col" style={{ width: c.width }} data-align={c.align} aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined}>
                      <span className="dtable-head">
                        {c.sort ? (
                          <button type="button" onClick={() => sortBy(c.id)}>
                            {c.header}
                            <Icon name="chevron-down" size={14} className={cx(!sorted && "opacity-30", sorted === "asc" && "rotate-180")} />
                          </button>
                        ) : (
                          c.header
                        )}
                        {f ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger aria-label={`Filter by ${f.name}`} data-on={f.value ? true : undefined}>
                              <Icon name="sliders" size={14} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="max-h-72 rounded-lg border-line-2 p-1.5 shadow-lift!">
                              <DropdownMenuRadioGroup value={f.value} onValueChange={(v) => pick(f.id, v)}>
                                {["", ...f.options].map((o) => (
                                  <DropdownMenuRadioItem key={o} value={o}>
                                    {o || "All"}
                                  </DropdownMenuRadioItem>
                                ))}
                              </DropdownMenuRadioGroup>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </span>
                    </TableHead>
                  );
                })}
                {actions.length ? (
                  <TableHead scope="col" data-align="right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {out.shown.map((row) => {
                const attention = needsAttention?.(row) ?? false;
                return (
                  <TableRow key={rowId(row)} data-attention={attention || undefined} onClick={(e) => rowClick(e, row)}>
                    {columns.map((c, i) => (
                      <TableCell key={c.id} data-label={c.header} data-phone={c.phone} data-align={c.align}>
                        {i === 0 ? (
                          <button type="button" className="dtable-open" onClick={() => onOpen(row)}>
                            {c.cell(row)}
                            {attention ? <span className="sr-only">, needs your attention</span> : null}
                          </button>
                        ) : (
                          c.cell(row)
                        )}
                      </TableCell>
                    ))}
                    {actions.length ? (
                      <TableCell data-actions>
                        {actions
                          .filter((a) => a.show?.(row) ?? true)
                          .map((a) => (
                            <button key={a.id} type="button" className="dtable-action" aria-label={a.label(row)} title={a.label(row)} onClick={() => onOpen(row, a.id)}>
                              <Icon name={a.icon} size={18} />
                            </button>
                          ))}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <Pager page={out.page} pages={out.pages} total={out.total} pageSize={pageSize} noun={noun} onPage={(page) => setState((s) => ({ ...s, page }))} />
    </div>
  );
}
