import { cx } from "@/components/ui/cx";

/**
 * The group chat's count. Red and solid with the number of unread messages; grey and outlined with
 * the total once everything is read. Nothing for an empty chat. The state is also in the words for
 * screen readers, so colour is never the only signal.
 */
export function ChatBadge({ unread, total, className }: { unread: number; total: number; className?: string }) {
  if (total === 0) return null;
  const isNew = unread > 0;
  return (
    <span
      className={cx(
        "inline-grid h-5 min-w-5 place-items-center rounded-full px-1 font-mono text-xs font-semibold tabular",
        isNew ? "bg-danger text-white" : "border border-line-2 text-ink-3",
        className,
      )}
    >
      <span aria-hidden="true">{isNew ? unread : total}</span>
      <span className="sr-only">{isNew ? `${unread} unread` : `${total} ${total === 1 ? "message" : "messages"}, all read`}</span>
    </span>
  );
}
