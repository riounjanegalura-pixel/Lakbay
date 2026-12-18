"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  chatStatus, groupFor,
  currentUser,
  dmChannel,
  repo,
  threadMessages,
  travelerInbox,
  tripView,
  useDb,
  type DbState,
  type InboxRow,
  type User,
} from "@/lib/db/repo";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { SignInGate, notTravelerText, shortName } from "@/components/account/session";
import { ChatBadge } from "@/components/bookings/chat-badge";
import { splitDestination } from "@/components/trips/trip-meta";
import { GroupChat } from "@/components/bookings/group-view";
import { CHAT_BOX, CHAT_FILL_PANE, CHAT_FILL_PANE_GROUP, Composer, MessageList, useNow, useOpenChat } from "./chat";
import { listTime } from "./chat-layout";

export const threadHref = (channel: string) => `/messages?thread=${encodeURIComponent(channel)}`;

/**
 * Traveler conversations with organizers (one per trip) and group chats. Phones: the list,
 * then the conversation as a drill-down with a back link (the URL carries the
 * open thread, so the browser back gesture works too). From 1024px: two
 * panes, list beside the conversation.
 */
export function MessagesView() {
  const db = useDb();
  const params = useSearchParams();
  const thread = params.get("thread");

  if (!db)
    return (
      <Loading label="Loading messages">
        <Skeleton className="h-9 w-44" />
        <div className="mt-6 space-y-2">
          <Skeleton className="h-20 rounded-lg" />
          <Skeleton className="h-20 rounded-lg" />
        </div>
      </Loading>
    );

  const user = currentUser(db);
  if (!user)
    return (
      <SignInGate title="Sign in to see your messages" icon="chat" next={thread ? threadHref(thread) : "/messages"}>
        Your conversations with organizers are kept with your account.
      </SignInGate>
    );
  if (user.role !== "traveler")
    return (
      <EmptyState
        as="h1"
        icon="chat"
        title="These are traveler messages"
        action={
          <ButtonLink href={user.role === "organizer" ? "/organizer" : "/admin"} variant="secondary">
            {user.role === "organizer" ? "Go to the organizer side" : "Go to the admin side"}
          </ButtonLink>
        }
      >
        <p>{notTravelerText(user)} Organizers answer joiners from the organizer side.</p>
      </EmptyState>
    );

  const threads = travelerInbox(db, user.id);
  const open = thread ? resolveThread(db, user, thread, threads) : null;
  const drilled = Boolean(thread);

  if (threads.length === 0 && !open)
    return (
      <>
        <h1 className="mb-5 text-3xl font-bold md:text-4xl">Messages</h1>
        <EmptyState
          icon="chat"
          title="No conversations yet"
          action={
            <ButtonLink href="/trips" variant="primary">
              Browse trips
            </ButtonLink>
          }
        >
          <p>
            Start one from any trip page: open the trip and choose <strong>Ask the organizer</strong>. Their answer shows
            up here, and you get a notification.
          </p>
        </EmptyState>
      </>
    );

  return (
    <div className="lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <section aria-labelledby="threads-h" className={cx(drilled && "max-lg:hidden")}>
        <h1 id="threads-h" className="mb-5 text-3xl font-bold md:text-4xl">
          Messages
        </h1>
        <ThreadList rows={threads} userId={user.id} current={open?.channel ?? null} />
      </section>

      <section aria-labelledby={open ? "conv-h" : undefined} aria-label={open ? undefined : "Conversation"} className={cx(!drilled && "max-lg:hidden", "min-w-0")}>
        {drilled ? (
          <Link
            href="/messages"
            className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-harbor no-underline hover:underline lg:hidden"
          >
            <Icon name="chevron-left" size={18} />
            All conversations
          </Link>
        ) : null}
        {open?.bookingId ? (
          <GroupConversation key={open.channel} db={db} user={user} bookingId={open.bookingId} />
        ) : open ? (
          <Conversation key={open.channel} db={db} user={user} channel={open.channel} packageId={open.packageId} />
        ) : drilled ? (
          <EmptyState as="h2" icon="chat" title="Conversation not found">
            <p>The link may be wrong, or it was removed.</p>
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

/** A channel this traveler may open: an existing thread, or their own (empty) DM about a trip. */
function resolveThread(db: DbState, user: User, channel: string, rows: InboxRow[]): { channel: string; packageId: string; bookingId?: string } | null {
  const found = rows.find((t) => t.channel === channel);
  if (found) return { channel, packageId: found.packageId, bookingId: found.kind === "group" ? found.bookingId ?? undefined : undefined };
  const [kind, packageId, travelerId] = channel.split(":");
  if (kind === "dm" && travelerId === user.id && packageId && tripView(db, packageId)) return { channel: dmChannel(packageId, user.id), packageId };
  return null;
}

/** The trip's group chat, in the same pane as a direct chat. */
function GroupConversation({ db, user, bookingId }: { db: DbState; user: User; bookingId: string }) {
  const g = groupFor(db, bookingId);
  if (!g) return null;
  const chat = chatStatus(db, user.id, g.channel);
  return (
    <>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="min-w-0">
          <h2 id="conv-h" className="text-xl font-bold leading-tight md:text-2xl">
            {g.trip.organizer.brand} group chat
          </h2>
          <p className="text-sm text-ink-2">{g.trip.c.name}</p>
        </div>
        <ButtonLink href={`/bookings/${bookingId}/group`} variant="secondary">
          View booking
        </ButtonLink>
      </header>
      <GroupChat g={g} viewerId={user.id} fill={CHAT_FILL_PANE_GROUP} active unread={chat.unread} firstUnreadId={chat.firstUnreadId} />
    </>
  );
}

function ThreadList({ rows, userId, current }: { rows: InboxRow[]; userId: string; current: string | null }) {
  const now = useNow();
  if (rows.length === 0) return <p className="text-ink-2">No other conversations.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-card shadow-paper">
      {rows.map((t) => {
        const on = t.channel === current;
        const group = t.kind === "group";
        const last = t.last;
        const who =
          !last ? "" : last.authorId === userId ? "You: " : group && last.authorId !== t.trip.pkg.organizerId ? `${shortName(last.author.name)}: ` : "";
        return (
          <li key={t.channel}>
            <Link
              href={threadHref(t.channel)}
              aria-current={on ? "true" : undefined}
              data-current={on || undefined}
              className={cx(
                "nav-item flex min-h-16 gap-3 px-4 py-3 font-normal no-underline before:left-0 before:top-3 before:bottom-3 before:w-[3px]",
                on ? "bg-harbor-wash/60" : "hover:bg-paper",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 font-semibold text-ink">{t.trip.organizer.brand}</span>
                  {last ? (
                    <time dateTime={last.createdAt} title={formatDateTime(last.createdAt)} className="flex-none font-mono text-xs text-ink-3 tabular">
                      {listTime(last.createdAt, now)}
                    </time>
                  ) : null}
                </span>
                <span className="flex items-center gap-1.5 text-sm text-ink-2">
                  {group ? <span className="flex-none rounded-sm border border-line-2 px-1 text-xs font-semibold">Group chat</span> : null}
                  <span className="truncate" title={t.trip.c.name}>
                    {t.trip.c.name}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center gap-2">
                  <span className={cx("min-w-0 flex-1 truncate text-sm", t.unread ? "text-ink" : "text-ink-3")} title={last?.text}>
                    {last ? `${who}${last.text}` : `Say hello to ${t.trip.organizer.brand}`}
                  </span>
                  {t.unread ? <ChatBadge unread={t.unread} total={t.unread} className="flex-none" /> : null}
                </span>
              </span>
              <Icon name="chevron-right" size={18} className="mt-0.5 text-ink-3 lg:hidden" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Conversation({ db, user, channel, packageId }: { db: DbState; user: User; channel: string; packageId: string }) {
  const chat = chatStatus(db, user.id, channel);
  const { box, newFrom } = useOpenChat({ active: true, userId: user.id, channel, unread: chat.unread, firstUnreadId: chat.firstUnreadId });
  const trip = tripView(db, packageId);
  if (!trip) return null;
  const msgs = threadMessages(db, channel);
  const { place } = splitDestination(trip.c.destination);
  return (
    <div ref={box} className={cx(CHAT_BOX, CHAT_FILL_PANE)}>
      <header className="mb-4 border-b border-line pb-3">
        <h2 id="conv-h" className="text-xl font-bold leading-tight md:text-2xl">
          <Link href={`/organizers/${trip.pkg.organizerId}`} className="no-underline hover:underline pointer-coarse:inline-block pointer-coarse:min-h-11">
            {trip.organizer.brand}
          </Link>
        </h2>
        <p className="text-sm text-ink-2">
          <Link href={`/trips/${trip.pkg.id}`} className="font-semibold text-harbor underline">
            {trip.c.name}
          </Link>{" "}
          · {place} · <span className="whitespace-nowrap font-mono tabular">{formatDateRange(trip.c.startDate, trip.c.endDate)}</span>
        </p>
      </header>
      <MessageList
        messages={msgs}
        viewerId={user.id}
        newFromId={newFrom}
        label={`Conversation with ${trip.organizer.brand}`}
        author={(m) =>
          m.authorId === trip.pkg.organizerId ? { name: trip.organizer.brand, tag: "Organizer" } : { name: msgs.find((x) => x.id === m.id)?.author.name ?? "Traveler" }
        }
        empty={<p>Ask {trip.organizer.brand} anything about this trip before you book. They are notified.</p>}
      />
      <Composer
        label={`Message to ${trip.organizer.brand}`}
        hint={`${trip.organizer.brand} is notified`}
        onSend={(text) => repo.sendMessage({ channel, authorId: user.id, text })}
      />
    </div>
  );
}
