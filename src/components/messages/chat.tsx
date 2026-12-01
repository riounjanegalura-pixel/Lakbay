"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { RuleError } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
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
}: {
  messages: ChatMessage[];
  viewerId: string;
  /** Display name and an optional tag (such as "Organizer") for each author. */
  author: (m: ChatMessage) => { name: string; tag?: string };
  label: string;
  empty: ReactNode;
}) {
  const lastRef = useRef<HTMLLIElement>(null);
  const count = useRef(messages.length);
  useEffect(() => {
    if (messages.length > count.current) lastRef.current?.scrollIntoView({ block: "nearest" });
    count.current = messages.length;
  }, [messages.length]);

  if (messages.length === 0) return <div className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-ink-2">{empty}</div>;

  return (
    <ol role="log" aria-label={label} className="flex flex-col gap-3">
      {messages.map((m, i) => {
        const mine = m.authorId === viewerId;
        const a = author(m);
        return (
          <li
            key={m.id}
            ref={i === messages.length - 1 ? lastRef : undefined}
            className={cx("flex scroll-mb-40", mine ? "justify-end" : "justify-start")}
          >
            <div
              className={cx(
                "min-w-0 max-w-[min(34rem,88%)] rounded-lg border px-3.5 py-2.5",
                mine ? "rounded-br-sm border-harbor/20 bg-harbor-wash" : "rounded-bl-sm border-line bg-card shadow-paper",
              )}
            >
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-semibold text-ink">{mine ? "You" : a.name}</span>
                {a.tag && !mine ? <span className="rounded-sm border border-line-2 px-1 text-xs font-semibold text-ink-2">{a.tag}</span> : null}
                <time dateTime={m.createdAt} className="font-mono text-xs text-ink-3 tabular">
                  {formatDateTime(m.createdAt)}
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
 * The composer: one textarea and Send. Sticky above the phone tab bar so it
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
          rows={2}
          maxLength={2000}
          enterKeyHint="send"
          autoComplete="off"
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
          className="min-h-12! flex-1 resize-none! py-2.5"
        />
        <Button type="submit" variant={sendVariant} className="flex-none">
          <Icon name="arrow-right" size={18} />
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
        {hint ?? label}. Ctrl + Enter also sends.
      </p>
      <p role="status" className="sr-only">
        {status}
      </p>
    </form>
  );
}
