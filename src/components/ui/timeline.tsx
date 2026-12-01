import { formatDateTime } from "@/lib/format";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./icon";
import type { Tone } from "./chip";

export interface TimelineItem {
  id: string;
  title: ReactNode;
  at: string;
  by?: ReactNode;
  note?: ReactNode;
  tone?: Tone;
  icon: IconName;
}

const markerTone: Record<Tone, string> = {
  neutral: "bg-paper-2 text-ink-2 border-line-2",
  info: "bg-harbor-wash text-harbor border-harbor/30",
  ok: "bg-ok-wash text-ok border-ok/30",
  warn: "bg-warn-wash text-warn border-warn/30",
  danger: "bg-danger-wash text-danger border-danger/30",
  accent: "bg-sun-wash text-sun-ink border-sun/30",
};

/** Chronological record. The order is the information, so it is an <ol>. */
export function Timeline({ items, label }: { items: TimelineItem[]; label: string }) {
  return (
    <ol aria-label={label} className="relative">
      {items.map((it, i) => (
        <li key={it.id} className="relative flex gap-3 pb-5 last:pb-0">
          {i < items.length - 1 ? (
            <span aria-hidden="true" className="absolute left-[0.9375rem] top-8 bottom-0 w-px bg-line-2" />
          ) : null}
          <span
            className={cx(
              "relative grid size-8 flex-none place-items-center rounded-full border",
              markerTone[it.tone ?? "neutral"],
            )}
          >
            <Icon name={it.icon} size={16} />
          </span>
          <div className="min-w-0 pt-1">
            <p className="font-semibold leading-snug">{it.title}</p>
            <p className="text-sm text-ink-3">
              <time dateTime={it.at} className="font-mono tabular">
                {formatDateTime(it.at)}
              </time>
              {it.by ? <> · {it.by}</> : null}
            </p>
            {it.note ? <div className="mt-1.5 text-sm text-ink-2">{it.note}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
