"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { RuleError, repo } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { layoutLog, timeOf } from "./chat-layout";
import { Button } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";

export interface ChatMessage {
  id: string;
  authorId: string;
  text: string;
  createdAt: string;
}

const noSubscribe = () => () => {};
const minuteNow = () => Math.floor(Date.now() / 60_000);
/** The current time to the minute, read on the client only (a page built ahead of time has no clock to show). */
export function useNow(): Date {
  return new Date(useSyncExternalStore(noSubscribe, minuteNow, () => 0) * 60_000);
}

/**
 * What opening a chat does: land on the "New messages" line, or on the newest message and the composer
 * when nothing is new, and count it as read. Returns the ref for the box holding the log and composer,
 * and the message the line goes above.
 */
export function useOpenChat({
  active,
  userId,
  channel,
  unread,
  firstUnreadId,
}: {
  /** The chat is on screen (its tab or conversation is the open one). */
  active: boolean;
  userId: string;
  channel: string;
  unread: number;
  firstUnreadId: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  // The "New messages" line stays for this visit, even after the messages count as read.
  const [newFrom, setNewFrom] = useState<string | null | undefined>(undefined);
  if (active && newFrom === undefined) setNewFrom(firstUnreadId);
  useEffect(() => {
    if (!active) return;
    const line = box.current?.querySelector<HTMLElement>("[data-new-line]");
    if (line) line.scrollIntoView({ block: "center" });
    else box.current?.scrollIntoView({ block: "end" });
  }, [active]);
  // Read means the chat is on screen and the page is in front: a message that lands while you look is read at once.
  useEffect(() => {
    if (!active) return;
    const mark = () => {
      if (document.visibilityState === "visible") repo.markChatRead({ userId, channel });
    };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [active, unread, userId, channel]);
  return { box, newFrom: newFrom ?? null };
}

/**
 * The box around a chat's log and composer. It keeps the end of the chat clear of the phone tab bar when
 * scrolled to, and is a column so the composer (`.composer`) sits at the bottom of the room the page has,
 * with any spare room between it and the log (no blank area under it).
 */
export const CHAT_BOX =
  "flex flex-col scroll-mb-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] md:scroll-mb-4 [&>.composer]:mt-auto [&>:has(+.composer)]:mb-4";

/*
 * How tall the box is at least: the viewport, less what the shell puts around it (app header, page padding,
 * the "All conversations" link where there is one). The box then reaches down into the page's bottom
 * padding by the difference to where the sticky composer rests (0.5rem over the tab bar, 1rem on desktop),
 * so a short chat ends with the composer in the same place a long one scrolls to. The constants are whole
 * class names so Tailwind finds them.
 *
 * These numbers are measured against the shell (app header, main padding, page heads) and must be retuned
 * with it. They err toward a small gap, never toward extra page scroll: the group page leaves room for a trip
 * name or meeting point that wraps to two more lines.
 */
/** Messages screens (traveler and organizer): phone, md and lg differ by the back link and the page padding. */
export const CHAT_FILL_PANE =
  "-mb-4 min-h-[calc(100dvh-13.25rem-var(--safe-bottom))] md:-mb-6 md:min-h-[calc(100dvh-10.25rem)] lg:min-h-[calc(100dvh-6.75rem)]";
/** A group chat in the Messages pane: the same, with its heading above the box. */
export const CHAT_FILL_PANE_GROUP =
  "-mb-4 min-h-[calc(100dvh-18.25rem-var(--safe-bottom))] md:-mb-6 md:min-h-[calc(100dvh-15.25rem)] lg:min-h-[calc(100dvh-11.75rem)]";
/** The chat tab on a booking's group page: the page heading and tabs sit above the box. */
export const CHAT_FILL_PAGE =
  "-mb-4 min-h-[calc(100dvh-34.5rem-var(--safe-bottom))] md:-mb-6 md:min-h-[calc(100dvh-26.25rem)]";

/**
 * A conversation as a log (role="log" is polite by default, so new messages
 * from another tab are announced). Your own messages sit on the right in a
 * harbor-wash slip and say "You"; never color or side alone.
 */
export function MessageList({
  messages,
  viewerId,
  author,
  label,
  empty,
  newFromId = null,
}: {
  /** The first message you have not read: a "New messages" line goes above it. */
  newFromId?: string | null;
  messages: ChatMessage[];
  viewerId: string;
  /** Display name and an optional tag (such as "Organizer") for each author. */
  author: (m: ChatMessage) => { name: string; tag?: string };
  label: string;
  empty: ReactNode;
}) {
  const now = useNow();
  const lastRef = useRef<HTMLLIElement>(null);
  const count = useRef(messages.length);
  useEffect(() => {
    if (messages.length > count.current) lastRef.current?.scrollIntoView({ block: "nearest" });
    count.current = messages.length;
  }, [messages.length]);

  if (messages.length === 0) return <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-ink-2">{empty}</div>;

  const items = layoutLog(messages, now, newFromId);
  return (
    <ol role="log" aria-label={label} className="flex flex-col gap-3">
      {items.map((item) => {
        if (item.kind === "day")
          return (
            <li key={item.key} className="flex justify-center pt-1 text-xs font-semibold text-ink-3">
              <span className="rounded-full bg-paper-2 px-2.5 py-0.5">{item.label}</span>
            </li>
          );
        if (item.kind === "new")
          return (
            <li key={item.key} data-new-line className="flex scroll-mt-24 items-center gap-3 text-xs font-semibold text-danger">
              <span className="h-px flex-1 bg-danger/40" aria-hidden="true" />
              New messages
              <span className="h-px flex-1 bg-danger/40" aria-hidden="true" />
            </li>
          );
        const m = item.message;
        const mine = m.authorId === viewerId;
        const a = author(m);
        return (
          <li
            key={m.id}
            ref={m.id === messages[messages.length - 1]?.id ? lastRef : undefined}
            className={cx("flex scroll-mb-56 md:scroll-mb-40", mine ? "justify-end" : "justify-start", !item.head && "-mt-1.5")}
          >
            <div
              className={cx(
                "min-w-0 max-w-[min(34rem,88%)] rounded-lg border px-3.5 py-2.5",
                mine ? "rounded-br-sm border-harbor/20 bg-harbor-wash" : "rounded-bl-sm border-line bg-card shadow-paper",
              )}
            >
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                {item.head ? <span className="font-semibold text-ink">{mine ? "You" : a.name}</span> : null}
                {item.head && a.tag && !mine ? <span className="rounded-sm border border-line-2 px-1 text-xs font-semibold text-ink-2">{a.tag}</span> : null}
                <time dateTime={m.createdAt} title={formatDateTime(m.createdAt)} className="font-mono text-xs text-ink-3 tabular">
                  {timeOf(m.createdAt)}
                </time>
              </p>
              <p className="mt-1 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{m.text}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The composer: one textarea and Send, one line high and growing to five. Sticky above the phone tab bar so it
 * stays in reach while the conversation scrolls; in DOM order, so Tab never
 * jumps. Ctrl/Cmd + Enter sends; Enter is a new line.
 */
export function Composer({
  label,
  hint,
  onSend,
  autoFocus = false,
  sticky = true,
  sendVariant = "primary",
}: {
  label: string;
  hint?: string;
  /** Throw a RuleError to show its message. */
  onSend: (text: string) => void;
  autoFocus?: boolean;
  /** Off where the composer is shown out of context (styleguide). */
  sticky?: boolean;
  /** "secondary" when the screen's one orange action is something else (a departure with requests waiting). */
  sendVariant?: "primary" | "secondary";
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  // Browsers without `field-sizing: content` get the same growth from the measured height; max-height still caps it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    // A new width rewraps the text, so measure again.
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [text]);

  const send = () => {
    if (!text.trim()) {
      setError("Write a message first.");
      ref.current?.focus();
      return;
    }
    try {
      onSend(text.trim());
      setText("");
      setError(null);
      setStatus("Sent.");
      ref.current?.focus();
    } catch (err) {
      setError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      send();
    }
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      className={cx(
        "composer mt-4 rounded-lg border border-line bg-card p-3",
        sticky ? "sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] z-20 shadow-lift md:bottom-4" : "shadow-paper",
      )}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="flex items-end gap-2">
        <Textarea
          ref={ref}
          id={id}
          name="message"
          rows={1}
          maxLength={2000}
          enterKeyHint="send"
          autoComplete="off"
          placeholder="Write a message"
          autoFocus={autoFocus}
          aria-describedby={[error ? `${id}-err` : null, `${id}-hint`].filter(Boolean).join(" ")}
          aria-invalid={error ? true : undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
            if (status) setStatus("");
          }}
          onKeyDown={onKeyDown}
          // 24px line + 9px padding + 1px border = Send's 44px; 140px is five lines.
          className="field-sizing-content max-h-35 min-h-11! min-w-0 flex-1 resize-none! py-[9px] leading-6 placeholder:truncate"
        />
        <Button type="submit" variant={sendVariant} className="flex-none">
          {/* On the narrowest phones the icon makes way, so the placeholder fits on its one line. */}
          <Icon name="arrow-right" size={18} className="max-[22.5rem]:hidden" />
          Send
        </Button>
      </div>
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
          <Icon name="alert" size={16} className="mt-0.5" />
          {error}
        </p>
      ) : null}
      <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink-3">
        {hint ?? label}.<span className="pointer-coarse:hidden"> Ctrl + Enter also sends.</span>
      </p>
      <p role="status" className="sr-only">
        {status}
      </p>
    </form>
  );
}
