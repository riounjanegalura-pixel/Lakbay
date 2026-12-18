"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { chatStatus, groupFor, repo, useDb, type GroupView as Group } from "@/lib/db/repo";
import { formatDateRange, formatDateTime, formatTime } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { BOOKING_STATUS } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Tabs } from "@/components/ui/tabs";
import { shortName } from "@/components/account/session";
import { cx } from "@/components/ui/cx";
import { CHAT_BOX, CHAT_FILL_PAGE, Composer, MessageList, useOpenChat } from "@/components/messages/chat";
import { DayByDay } from "@/components/trips/trip-detail";
import { BookingPageHead, FrameSkeleton, Gate, ownedBooking } from "./booking-frame";
import { ChatBadge } from "./chat-badge";

/** /bookings/[id]/group: confirmed and completed bookings only. */
export function GroupView({ id }: { id: string }) {
  const db = useDb();
  // Messages links straight to the chat with ?tab=chat.
  const wanted = useSearchParams().get("tab") === "chat" ? "chat" : "announcements";
  const [tab, setTab] = useState(wanted);
  const [from, setFrom] = useState(wanted);
  if (from !== wanted) {
    setFrom(wanted);
    setTab(wanted);
  }
  if (!db) return <FrameSkeleton label="Loading group page" />;
  const owned = ownedBooking(db, id);
  if ("blocked" in owned) return owned.blocked;
  const { v } = owned;
  const b = v.booking;
  const g = groupFor(db, id);
  const chat = chatStatus(db, b.travelerId, `group:${b.packageId}`);

  if (!g) {
    const why =
      b.status === "awaiting_payment"
        ? `It opens once your first payment is confirmed and the booking is confirmed. Then you'll see announcements, the group chat and the day-by-day plan.`
        : `This booking is ${BOOKING_STATUS[b.status].label.toLowerCase()}, so it is not part of the group for this departure.`;
    return (
      <Gate
        back={`/bookings/${b.id}`}
        backLabel="Booking details"
        icon="users"
        title="The group page is for confirmed joiners"
        action={
          <ButtonLink href={`/bookings/${b.id}`} variant="secondary">
            Back to the booking
          </ButtonLink>
        }
      >
        {why}
      </Gate>
    );
  }

  return (
    <>
      <BookingPageHead v={v} title="Group page" progress={false} />
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <Icon name="users" size={18} className="text-harbor" />
          <span>
            <span className="font-mono font-semibold tabular text-ink">{g.seatCount}</span> {g.seatCount === 1 ? "joiner" : "joiners"} confirmed
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Icon name="pin" size={18} className="text-harbor" />
          {g.trip.c.meetingPoint}
        </span>
      </p>
      <Tabs
        className="mt-5"
        label="Group page sections"
        fill
        value={tab}
        onChange={setTab}
        items={[
          { id: "announcements", label: <TabLabel text="Announcements" n={g.announcements.length} />, content: <Announcements g={g} /> },
          {
            id: "chat",
            label: (
              <span className="inline-flex flex-col items-center gap-0.5 text-[0.8125rem] sm:flex-row sm:gap-1.5 sm:text-base">
                Chat
                <ChatBadge unread={chat.unread} total={chat.total} />
                {chat.total === 0 ? <span className="h-5 sm:hidden" aria-hidden="true" /> : null}
              </span>
            ),
            content: <GroupChat g={g} viewerId={b.travelerId} active={tab === "chat"} unread={chat.unread} firstUnreadId={chat.firstUnreadId} />,
          },
          {
            id: "itinerary",
            label: (
              <span className="inline-flex flex-col items-center gap-0.5 text-[0.8125rem] sm:text-base">
                Itinerary
                <span className="h-5 sm:hidden" aria-hidden="true" />
              </span>
            ),
            content: <Itinerary g={g} />,
          },
        ]}
      />
    </>
  );
}

function TabLabel({ text, n }: { text: string; n: number }) {
  return (
    <span className="inline-flex flex-col items-center gap-0.5 text-[0.8125rem] sm:flex-row sm:gap-1.5 sm:text-base">
      {text}
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-paper-2 px-1 font-mono text-xs tabular text-ink-3">{n}</span>
    </span>
  );
}

function Announcements({ g }: { g: Group }) {
  if (g.announcements.length === 0)
    return (
      <p className="rounded-lg border border-dashed border-line-2 px-4 py-6 text-ink-2">
        No announcements yet. {g.trip.organizer.brand} posts trip updates here, such as the final meeting time, and you get a notification.
      </p>
    );
  return (
    <ul className="space-y-3">
      {g.announcements.map((a) => (
        <li key={a.id}>
          <article className="rounded-lg border border-line bg-card p-4 shadow-paper">
            <h3 className="flex items-start gap-2 text-lg font-semibold leading-snug">
              <Icon name="megaphone" size={20} className="mt-0.5 text-harbor" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{a.title}</span>
            </h3>
            <p className="mt-1.5 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{a.text}</p>
            <p className="mt-2 text-sm text-ink-3">
              From <span className="font-semibold text-ink-2">{a.organizerName}</span> ·{" "}
              <time dateTime={a.createdAt} className="font-mono tabular">
                {formatDateTime(a.createdAt)}
              </time>
            </p>
          </article>
        </li>
      ))}
    </ul>
  );
}

export function GroupChat({
  g,
  viewerId,
  active,
  unread,
  firstUnreadId,
  fill = CHAT_FILL_PAGE,
}: {
  g: Group;
  viewerId: string;
  /** How tall the chat is at least (a `CHAT_FILL_*` class): it depends on what is above it. */
  fill?: string;
  active: boolean;
  unread: number;
  firstUnreadId: string | null;
}) {
  const byId = new Map(g.messages.map((m) => [m.id, m]));
  const { box, newFrom } = useOpenChat({ active, userId: viewerId, channel: g.channel, unread, firstUnreadId });
  return (
    <div ref={box} className={cx(CHAT_BOX, fill)}>
      <p className="mb-4 text-sm text-ink-3">
        Only confirmed joiners and {g.trip.organizer.brand} can read and post here. Other joiners see your first name and last initial, never your
        booking.
      </p>
      <MessageList
        messages={g.messages}
        viewerId={viewerId}
        label="Group chat"
        newFromId={newFrom}
        author={(m) => {
          const full = byId.get(m.id);
          if (full?.isOrganizer) return { name: g.trip.organizer.brand, tag: "Organizer" };
          return { name: shortName(full?.author.name ?? "Joiner") };
        }}
        empty={<p>No messages yet. Say hello, or ask the group about rides to the meeting point.</p>}
      />
      <Composer
        label="Message to the group"
        hint="Everyone in the group can read it"
        onSend={(text) => repo.sendMessage({ channel: g.channel, authorId: viewerId, text })}
      />
    </div>
  );
}

function Itinerary({ g }: { g: Group }) {
  const c = g.trip.c;
  return (
    <>
      <dl className="mb-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <div className="flex gap-3">
          <Icon name="calendar" size={20} className="mt-0.5 text-harbor" />
          <div>
            <dt className="text-sm text-ink-3">Dates</dt>
            <dd className="font-mono font-medium tabular">{formatDateRange(c.startDate, c.endDate)}</dd>
          </div>
        </div>
        <div className="flex gap-3">
          <Icon name="pin" size={20} className="mt-0.5 text-harbor" />
          <div>
            <dt className="text-sm text-ink-3">Meeting point</dt>
            <dd className="font-medium">
              {c.meetingPoint}
              {c.callTime ? <span className="block text-sm text-ink-2">Call time {formatTime(c.callTime)}</span> : null}
            </dd>
          </div>
        </div>
      </dl>
      <h3 className="sr-only">Day by day</h3>
      <DayByDay c={c} headingLevel="h4" />
    </>
  );
}
