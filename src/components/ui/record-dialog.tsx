"use client";

import type { ReactNode } from "react";
import { useRecordView } from "@/lib/list";
import { DataTable } from "./data-table";
import { Sheet } from "./sheet";

/** One record from a table: its facts, anything else about it, and its actions as worded buttons. Fills a phone screen. */
export function RecordDialog({
  open,
  onClose,
  title,
  facts,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  facts?: [ReactNode, ReactNode][];
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} fullOnPhone footer={actions ? <div className="flex flex-wrap justify-end gap-2">{actions}</div> : undefined}>
      {facts?.length ? (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2">
          {facts.map(([k, v], i) => (
            <div key={i} className="contents">
              <dt className="text-sm text-ink-3">{k}</dt>
              <dd className="font-medium [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children ? <div className="mt-4 space-y-4">{children}</div> : null}
    </Sheet>
  );
}

type TableProps<T> = Omit<Parameters<typeof DataTable<T>>[0], "onOpen">;

/** A table whose rows open the screen's own card, with its buttons, in a pop-up. */
export function RecordTable<T>({
  titleOf,
  render,
  onAction,
  ...table
}: TableProps<T> & {
  titleOf: (row: T) => ReactNode;
  render: (row: T) => ReactNode;
  /** Return true when the action was handled and the pop-up should stay shut. */
  onAction?: (row: T, action?: string) => boolean;
}) {
  const view = useRecordView(table.rows, table.rowId);
  const row = view.row;
  // Once a record has left the list (handled), its old buttons must not stay on screen.
  const here = row !== null && table.rows.some((r) => table.rowId(r) === table.rowId(row));
  return (
    <>
      <DataTable {...table} onOpen={(r, action) => (onAction?.(r, action) ? undefined : view.show(r, action))} />
      {row ? (
        <Sheet open={view.open && here} onClose={view.close} title={titleOf(row)} fullOnPhone>
          <div className="record-card">{render(row)}</div>
        </Sheet>
      ) : null}
    </>
  );
}
