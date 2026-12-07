"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  currentUser,
  dmChannel,
  repo,
  threadMessages,
  travelerThreads,
  tripView,
  useDb,
  type DbState,
  type ThreadRow,
  type User,
} from "@/lib/db/repo";
import { formatDateRange, formatDateTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { SignInGate, notTravelerText } from "@/components/account/session";
import { splitDestination } from "@/components/trips/trip-meta";
import { Composer, MessageList } from "./chat";

export const threadHref = (channel: string) => `/messages?thread=${encodeURIComponent(channel)}`;

/**
 * Traveler conversations with organizers, one per trip. Phones: the list,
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

  const threads = travelerThreads(db, user.id);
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
        <ThreadList threads={threads} current={open?.channel ?? null} />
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
        {open ? (
          <Conversation key={open.channel} db={db} user={user} channel={open.channel} packageId={open.packageId} />
        ) : drilled ? (
          <EmptyState as="h2" icon="chat" title="Conversation not found">
            <p>The link may be wrong, or the sample data was reset.</p>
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
function resolveThread(db: DbState, user: User, channel: string, threads: ThreadRow[]): { channel: string; packageId: string } | null {
  const found = threads.find((t) => t.channel === channel);
  if (found) return { channel, packageId: found.packageId };
  const [kind, packageId, travelerId] = channel.split(":");
  if (kind === "dm" && travelerId === user.id && packageId && tripView(db, packageId)) return { channel: dmChannel(packageId, user.id), packageId };
  return null;
}

function ThreadList({ threads, current }: { threads: ThreadRow[]; current: string | null }) {
  if (threads.length === 0) return <p className="text-ink-2">No other conversations.</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-card shadow-paper">
      {threads.map((t) => {
        const on = t.channel === current;
        const { place } = splitDestination(t.trip.c.destination);
        const lastMine = t.last?.authorId === t.traveler.id;
        return (
          <li key={t.channel}>
            <Link
              href={threadHref(t.channel)}
              aria-current={on ? "true" : undefined}
              data-current={on || undefined}
              className={cx(
                "nav-item flex min-h-16 gap-3 px-4 py-3 no-underline before:left-0 before:top-3 before:bottom-3 before:w-[3px]",
                on ? "bg-harbor-wash/60" : "hover:bg-paper",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 font-semibold text-ink">{t.organizerName}</span>
                  {t.last ? (
                    <time dateTime={t.last.createdAt} className="flex-none font-mono text-xs text-ink-3 tabular">
                      {formatDateTime(t.last.createdAt)}
                    </time>
                  ) : null}
                </span>
                <span className="block truncate text-sm text-ink-2" title={`${place} · ${t.trip.c.name}`}>
                  {place} · {t.trip.c.name}
                </span>
                {t.last ? (
                  <span className="mt-0.5 block truncate text-sm text-ink-3" title={t.last.text}>
                    {lastMine ? "You: " : ""}
                    {t.last.text}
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

function Conversation({ db, user, channel, packageId }: { db: DbState; user: User; channel: string; packageId: string }) {
  const trip = tripView(db, packageId);
  if (!trip) return null;
  const msgs = threadMessages(db, channel);
  const { place } = splitDestination(trip.c.destination);
  return (
    <>
      <header className="mb-4 border-b border-line pb-4">
        <p className="font-mono text-sm font-semibold uppercase tracking-wide text-harbor tabular">
          {place} · {formatDateRange(trip.c.startDate, trip.c.endDate)}
        </p>
        <h2 id="conv-h" className="mt-1 text-2xl font-bold leading-tight">
          <Link href={`/trips/${trip.pkg.id}`} className="no-underline hover:underline">
            {trip.c.name}
          </Link>
        </h2>
        <p className="mt-1 text-ink-2">
          With{" "}
          <Link href={`/organizers/${trip.pkg.organizerId}`} className="font-semibold text-harbor underline">
            {trip.organizer.brand}
          </Link>
        </p>
      </header>
      <MessageList
        messages={msgs}
        viewerId={user.id}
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
    </>
  );
}
