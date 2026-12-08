import type { ChatMessage } from "./chat";

const TZ = "Asia/Manila";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const labelFmt = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: TZ });
const timeFmt = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: TZ });

/** Same author, same day, and no more than this apart: one name header for the run. */
export const RUN_GAP_MS = 5 * 60_000;

/** The Manila calendar day of a time, as YYYY-MM-DD. */
export const dayOf = (value: string | Date): string => dayFmt.format(new Date(value));

/** "Today", "Yesterday" or "Dec 6". */
export function dayLabel(value: string | Date, now: Date): string {
  const day = dayOf(value);
  if (day === dayOf(now)) return "Today";
  if (day === dayOf(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return labelFmt.format(new Date(value));
}

/** "1:10 PM". */
export const timeOf = (value: string | Date): string => timeFmt.format(new Date(value)).replace(/\s?(am|pm)/i, (_, p: string) => ` ${p.toUpperCase()}`);

/** A conversation list's time: "1:10 PM" today, otherwise "Dec 6". */
export const listTime = (value: string | Date, now: Date): string =>
  dayOf(value) === dayOf(now) ? timeOf(value) : labelFmt.format(new Date(value));

export type LogItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "new"; key: string }
  | { kind: "message"; key: string; message: ChatMessage; head: boolean };

/**
 * Lays a conversation out as a log: a day label where the day changes, a "New messages" line before the
 * first unread one, and a name header only at the start of a run by one person.
 */
export function layoutLog(messages: ChatMessage[], now: Date, firstUnreadId: string | null = null): LogItem[] {
  const items: LogItem[] = [];
  let prev: ChatMessage | null = null;
  for (const m of messages) {
    const newDay = !prev || dayOf(prev.createdAt) !== dayOf(m.createdAt);
    if (newDay) items.push({ kind: "day", key: `day-${dayOf(m.createdAt)}`, label: dayLabel(m.createdAt, now) });
    const isFirstUnread = m.id === firstUnreadId;
    if (isFirstUnread) items.push({ kind: "new", key: "new" });
    const run = !!prev && !newDay && !isFirstUnread && prev.authorId === m.authorId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() <= RUN_GAP_MS;
    items.push({ kind: "message", key: m.id, message: m, head: !run });
    prev = m;
  }
  return items;
}
