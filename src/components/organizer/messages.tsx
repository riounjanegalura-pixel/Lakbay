"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { chatStatus, organizerThreads, repo, threadMessages, type ThreadRow } from "@/lib/db/repo";
import { formatDateRange } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Notice } from "@/components/ui/surface";
import { CHAT_BOX, CHAT_FILL_PANE, Composer, MessageList, useNow, useOpenChat } from "@/components/messages/chat";
import { listTime } from "@/components/messages/chat-layout";
import { splitDestination } from "@/components/trips/trip-meta";
import { OrganizerScreen, PageHead, type OrgCtx } from "./kit";

export const orgThreadHref = (channel: string) => `/organizer/messages?thread=${encodeURIComponent(channel)}`;

/** A conversation waits on the organizer when the traveler spoke last. */
export const awaitsReply = (t: ThreadRow, organizerId: string) => t.last !== null && t.last.authorId !== organizerId;

/** Threads where the traveler spoke last: the Messages badge. */
export function threadsAwaitingReply(threads: ThreadRow[], organizerId: string): number {
  return threads.filter((t) => awaitsReply(t, organizerId)).length;
}

/**
 * Conversations with travelers about your trips, mirroring the traveler's
 * Messages: phones drill down (list, then the conversation, the URL carries
 * `?thread=`), two panes from 1024px. Questions from people who have not
 * booked are marked "Hasn't booked yet" so they read as a chance to win a joiner.
 */
export function OrganizerMessages() {
  return <OrganizerScreen title="Messages">{(ctx) => <Messages ctx={ctx} />}</OrganizerScreen>;
}

function Messages({ ctx }: { ctx: OrgCtx }) {
  const params = useSearchParams();
  const thread = params.get("thread");
  // Whoever is waiting for a reply sits on top; each group stays newest first.
  const threads = organizerThreads(ctx.db, ctx.user.id).sort((a, b) => Number(!awaitsReply(a, ctx.user.id)) - Number(!awaitsReply(b, ctx.user.id)));
  const open = thread ? (threads.find((t) => t.channel === thread) ?? null) : null;
  const drilled = Boolean(thread);
  const waiting = threadsAwaitingReply(threads, ctx.user.id);

  if (threads.length === 0)
    return (
      <>
        <PageHead title="Messages">Questions from travelers about your trips, before and after they book.</PageHead>
        <EmptyState
          icon="chat"
          title="No conversations yet"
          action={
            <ButtonLink href="/organizer/packages" variant="secondary">
              Your packages
            </ButtonLink>
          }
        >
          <p>
            Travelers start one with <strong>Ask the organizer</strong> on a trip page. You get a notification and the
            conversation shows up here.
          </p>
        </EmptyState>
      </>
    );

  return (
    <div className="lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <section aria-labelledby="othreads-h" className={cx(drilled && "max-lg:hidden")}>
        <h1 id="othreads-h" className="text-3xl font-bold">
          Messages
        </h1>
        <p className="mb-5 mt-1.5 text-ink-2">
          {waiting > 0 ? (
            <>
              <span className="font-mono font-semibold tabular text-ink">{waiting}</span> waiting for your reply
            </>
          ) : (
            "All answered."
          )}
        </p>
        <ThreadList threads={threads} organizerId={ctx.user.id} current={open?.channel ?? null} />
      </section>

      <section
        aria-labelledby={open ? "oconv-h" : undefined}
        aria-label={open ? undefined : "Conversation"}
        className={cx(!drilled && "max-lg:hidden", "min-w-0")}
      >
        {drilled ? (
          <Link
            href="/organizer/messages"
            className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline lg:hidden"
          >
            <Icon name="chevron-left" size={18} />
            All conversations
          </Link>
        ) : null}
        {open ? (
          <Conversation key={open.channel} ctx={ctx} t={open} />
        ) : drilled ? (
          <EmptyState as="h2" icon="chat" title="Conversation not found">
            <p>It may be about another organizer&apos;s trip, or it was removed.</p>
          </EmptyState>
        ) : (
          <div className="hidden rounded-lg border border-dashed border-line-2 px-6 py-16 text-center text-ink-2 lg:block">
            <Icon name="chat" size={24} className="mx-auto text-harbor" />
            <p className="mt-2">Choose a conversation to read it and reply.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ThreadList({ threads, organizerId, current }: { threads: ThreadRow[]; organizerId: string; current: string | null }) {
  const now = useNow();
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-card shadow-paper">
      {threads.map((t) => {
        const on = t.channel === current;
        const { place } = splitDestination(t.trip.c.destination);
        const mine = t.last?.authorId === organizerId;
        const waiting = awaitsReply(t, organizerId);
        return (
          <li key={t.channel}>
            <Link
              href={orgThreadHref(t.channel)}
              aria-current={on ? "true" : undefined}
              data-current={on || undefined}
              className={cx(
                "nav-item flex min-h-16 gap-3 px-4 py-3 no-underline before:left-0 before:top-3 before:bottom-3 before:w-[3px]",
                on ? "bg-harbor-wash/60" : "hover:bg-paper",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cx("min-w-0 text-ink", waiting ? "font-bold" : "font-semibold")}>{t.traveler.name}</span>
                  {t.last ? (
                    <time dateTime={t.last.createdAt} className="flex-none font-mono text-xs text-ink-3 tabular">
                      {listTime(t.last.createdAt, now)}
                    </time>
                  ) : null}
                </span>
                <span className="block truncate text-sm text-ink-2" title={`${place} · ${t.trip.c.name}`}>
                  {place} · {t.trip.c.name}
                </span>
                {t.last ? (
                  <span className="mt-0.5 block truncate text-sm text-ink-3" title={t.last.text}>
                    {mine ? "You: " : ""}
                    {t.last.text}
                  </span>
                ) : null}
                {t.preBooking || waiting ? (
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    {t.preBooking ? (
                      <Chip tone="info" icon="user">
                        Hasn&apos;t booked yet
                      </Chip>
                    ) : null}
                    {waiting ? (
                      <Chip tone="accent" icon="arrow-right">
                        Your turn
                      </Chip>
                    ) : null}
                  </span>
                ) : null}
              </span>
              <Icon name="chevron-right" size={18} className="mt-0.5 text-ink-3 lg:hidden" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Conversation({ ctx, t }: { ctx: OrgCtx; t: ThreadRow }) {
  const msgs = threadMessages(ctx.db, t.channel);
  const chat = chatStatus(ctx.db, ctx.user.id, t.channel);
  const { box, newFrom } = useOpenChat({ active: true, userId: ctx.user.id, channel: t.channel, unread: chat.unread, firstUnreadId: chat.firstUnreadId });
  const { place } = splitDestination(t.trip.c.destination);
  const pkg = t.trip.pkg;
  const tripHref = pkg.status === "published" || pkg.status === "cancelled" ? `/organizer/departures/${pkg.id}` : `/organizer/packages/${pkg.id}`;
  const first = t.traveler.name.split(/\s+/)[0] || t.traveler.name;
  return (
    <div ref={box} className={cx(CHAT_BOX, CHAT_FILL_PANE)}>
      <header className="mb-4 border-b border-line pb-4">
        <p className="font-mono text-sm font-semibold uppercase tracking-wide text-harbor tabular">
          {place} · {formatDateRange(t.trip.c.startDate, t.trip.c.endDate)}
        </p>
        <h2 id="oconv-h" className="mt-1 text-2xl font-bold leading-tight [overflow-wrap:anywhere]">
          {t.traveler.name}
        </h2>
        <p className="mt-1 text-ink-2">
          About{" "}
          <Link href={tripHref} className="font-semibold text-harbor underline">
            {t.trip.c.name}
          </Link>
        </p>
      </header>
      {t.preBooking ? (
        <Notice tone="info" icon="user" title={`${first} hasn't booked yet`} className="mb-4">
          A question before booking. A clear answer here is often what turns it into a request.
        </Notice>
      ) : null}
      <MessageList
        messages={msgs}
        viewerId={ctx.user.id}
        newFromId={newFrom}
        label={`Conversation with ${t.traveler.name}`}
        author={(m) => {
          const a = msgs.find((x) => x.id === m.id)?.author;
          return { name: a?.name ?? "Traveler" };
        }}
        empty={<p>No messages yet.</p>}
      />
      <Composer
        label={`Reply to ${t.traveler.name}`}
        hint={`${first} is notified`}
        onSend={(text) => repo.sendMessage({ channel: t.channel, authorId: ctx.user.id, text })}
      />
    </div>
  );
}
