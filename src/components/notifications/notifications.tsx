"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { bookingView, currentUser, notificationsFor, nowOf, repo, unreadCount, useDb, type AppNotification, type DbState } from "@/lib/db/repo";
import { formatDateTime } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { SignInGate } from "@/components/account/session";
import { dayOf, timeOf } from "@/components/messages/chat-layout";

/** A payment notice whose booking is still waiting for the traveler's money. */
function needsPayment(db: DbState, n: AppNotification): boolean {
  const id = /^\/bookings\/([^/]+)\/pay$/.exec(n.href)?.[1];
  const kind = id ? bookingView(db, id)?.nextAction.kind : undefined;
  return kind === "pay" || kind === "reupload" || kind === "pay_balance";
}

/** Newest first, split into Today, Yesterday and Earlier (Manila days); empty headings are left out. */
function byDay(items: AppNotification[], now: Date) {
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000));
  const label = (n: AppNotification) => (dayOf(n.createdAt) === today ? "Today" : dayOf(n.createdAt) === yesterday ? "Yesterday" : "Earlier");
  // Sort by time, not list position, so a notice made later (or by a clock jump) never sits below an older one. Ties keep their order.
  const sorted = [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return ["Today", "Yesterday", "Earlier"].map((day) => ({ day, rows: sorted.filter((n) => label(n) === day) })).filter((g) => g.rows.length > 0);
}

/**
 * One list for the bell sheet and the page. Unread is never color alone: a
 * filled dot against a hollow one and a heavier title, and screen readers hear
 * "unread" or "read". Opening an item marks it read.
 */
export function NotificationList({
  items,
  userId,
  onOpen,
  dense = false,
}: {
  items: AppNotification[];
  userId: string;
  onOpen?: () => void;
  dense?: boolean;
}) {
  const db = useDb();
  if (!db) return null;
  return (
    <div className="space-y-5">
      {byDay(items, nowOf(db)).map(({ day, rows }) => (
        <section key={day} aria-label={day}>
          <h2 className="mb-2 text-sm font-semibold text-ink-3">{day}</h2>
          <ul className={cx("divide-y divide-line", !dense && "rounded-lg border border-line bg-card shadow-paper")}>
            {rows.map((n) => (
        <li key={n.id}>
          <Link
            href={n.href}
            onClick={() => {
              if (!n.read) repo.markNotificationRead({ id: n.id, userId });
              onOpen?.();
            }}
            className={cx(
              "flex gap-3 no-underline transition-colors hover:bg-paper",
              dense ? "-mx-1 rounded-md px-2 py-3" : "px-4 py-3.5",
            )}
          >
            <span className="mt-1.5 grid size-2.5 flex-none place-items-center" aria-hidden="true">
              <span className={cx("size-2.5 rounded-full", n.read ? "border border-line-3" : "bg-harbor")} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className={cx("[overflow-wrap:anywhere]", dense && "line-clamp-2", n.read ? "font-medium text-ink-2" : "font-semibold text-ink")}>{n.title}</span>
                <span className="sr-only">({n.read ? "read" : "unread"})</span>
                {needsPayment(db, n) ? <span className="rounded-sm bg-danger px-1.5 text-xs font-semibold text-white">Payment needed</span> : null}
              </span>
              {/* The bell sheet previews (three lines at most); the full text is on /notifications. */}
              <span className={cx("mt-0.5 block text-sm text-ink-2 [overflow-wrap:anywhere]", dense && "line-clamp-3")}>{n.body}</span>
              <time dateTime={n.createdAt} className="mt-1 block font-mono text-xs text-ink-3 tabular">
                {day === "Today" ? timeOf(n.createdAt) : formatDateTime(n.createdAt)}
              </time>
            </span>
            <Icon name="chevron-right" size={18} className="mt-1 text-ink-3" />
          </Link>
        </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const SHEET_MAX = 8;

/** Counts with a thousands separator: "1,074 unread". */
const count = (n: number) => new Intl.NumberFormat("en-PH").format(n);

/** The bell's sheet: latest notifications, mark all read, a way to the full page. */
export function NotificationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const user = db ? currentUser(db) : null;
  const all = db && user ? notificationsFor(db, user.id) : [];
  const unread = db && user ? unreadCount(db, user.id) : 0;
  const statusRef = useRef<HTMLParagraphElement>(null);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Notifications"
      description={user ? (unread > 0 ? `${count(unread)} unread` : "All read") : "Sign in to see your notifications"}
      footer={
        user ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="quiet"
              size="sm"
              disabled={unread === 0}
              onClick={() => {
                repo.markNotificationsRead(user.id);
                statusRef.current?.focus();
              }}
            >
              <Icon name="check" size={18} />
              Mark all read
            </Button>
            <ButtonLink href="/notifications" variant="secondary" size="sm" onClick={onClose}>
              See all
            </ButtonLink>
          </div>
        ) : null
      }
    >
      <p ref={statusRef} tabIndex={-1} role="status" className="sr-only">
        {unread === 0 && all.length > 0 ? "All notifications marked read." : ""}
      </p>
      {!user ? (
        <div className="space-y-3">
          <p className="text-ink-2">Updates about your requests, payments and messages show here once you are signed in.</p>
          <ButtonLink href="/login" variant="secondary" onClick={onClose}>
            Sign in
          </ButtonLink>
        </div>
      ) : all.length === 0 ? (
        <p className="text-ink-2">Nothing yet. You&apos;re told here when an organizer answers, a receipt is checked, or a message arrives.</p>
      ) : (
        <>
          <NotificationList items={all.slice(0, SHEET_MAX)} userId={user.id} onOpen={onClose} dense />
          {all.length > SHEET_MAX ? (
            <p className="mt-2 text-sm text-ink-3">
              Showing the latest {SHEET_MAX} of <span className="font-mono tabular">{all.length}</span>.
            </p>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

/** Bell trigger for the shell header and rail. */
export function BellButton({ count, onClick, className }: { count: number; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={cx("btn btn-quiet relative px-2.5", className)}
    >
      <Icon name="bell" size={22} />
      <span className="sr-only">Notifications{count > 0 ? `, ${count} unread` : ""}</span>
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute right-0.5 top-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-harbor-ink px-1 font-mono text-[0.6875rem] font-semibold leading-none text-white"
        >
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </button>
  );
}

/** /notifications */
export function NotificationsPage() {
  const db = useDb();
  const router = useRouter();
  const statusRef = useRef<HTMLParagraphElement>(null);
  if (!db)
    return (
      <Loading label="Loading notifications">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="mt-6 h-64 rounded-lg" />
      </Loading>
    );
  const user = currentUser(db);
  if (!user)
    return (
      <SignInGate title="Sign in to see your notifications" icon="bell">
        Updates about your requests, receipts, refunds and messages are kept here for your account.
      </SignInGate>
    );
  const all = notificationsFor(db, user.id);
  const unread = unreadCount(db, user.id);

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="text-3xl font-bold md:text-4xl">Notifications</h1>
          <p ref={statusRef} tabIndex={-1} className="mt-1 text-ink-2 focus:outline-none" aria-live="polite">
            {all.length === 0 ? "Nothing yet." : unread > 0 ? `${count(unread)} unread of ${count(all.length)}` : `All ${count(all.length)} read`}
          </p>
        </div>
        {all.length > 0 ? (
          <Button
            variant="secondary"
            disabled={unread === 0}
            onClick={() => {
              repo.markNotificationsRead(user.id);
              statusRef.current?.focus();
            }}
          >
            <Icon name="check" size={18} />
            Mark all as read
          </Button>
        ) : null}
      </header>
      {all.length === 0 ? (
        <EmptyState
          icon="bell"
          title="No notifications yet"
          action={
            <ButtonLink href={user.role === "traveler" ? "/trips" : user.role === "organizer" ? "/organizer" : "/admin"} variant="secondary">
              {user.role === "traveler" ? "Browse trips" : "Go to your overview"}
            </ButtonLink>
          }
        >
          <p>You&apos;re told here when something on a booking changes or a message arrives.</p>
        </EmptyState>
      ) : (
        <DataTable
          label="Notifications"
          noun="notifications"
          rows={[...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt))}
          rowId={(n) => n.id}
          now={nowOf(db)}
          columns={[
            {
              id: "update",
              header: "Update",
              cell: (n) => (
                <>
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    {n.title}
                    <span className="sr-only">({n.read ? "read" : "unread"})</span>
                    {needsPayment(db, n) ? <span className="rounded-sm bg-danger px-1.5 text-xs font-semibold text-white">Payment needed</span> : null}
                  </span>
                  <span className="mt-0.5 block text-sm font-normal text-ink-2">{n.body}</span>
                </>
              ),
            },
            { id: "when", header: "When", sort: true, cell: (n) => <time dateTime={n.createdAt}>{formatDateTime(n.createdAt)}</time> },
          ]}
          spec={{
            searchText: (n) => `${n.title} ${n.body}`,
            filterValue: { status: (n) => (n.read ? "Read" : "Unread") },
            sortValue: { when: (n) => n.createdAt },
            dateOf: (n) => n.createdAt,
          }}
          needsAttention={(n) => !n.read}
          onOpen={(n) => {
            if (!n.read) repo.markNotificationRead({ id: n.id, userId: user.id });
            router.push(n.href);
          }}
          empty={null}
        />
      )}
    </>
  );
}
