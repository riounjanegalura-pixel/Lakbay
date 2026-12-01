"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  adminOverview,
  currentUser,
  organizerReceipts,
  disputesAwaitingReply,
  organizerRefunds,
  organizerRequests,
  organizerThreads,
  repo,
  useDb,
  type Role,
} from "@/lib/db/repo";
import { threadsAwaitingReply } from "@/components/organizer/messages";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { useNow } from "@/components/ui/use-now";
import { BellButton, NotificationSheet } from "@/components/notifications/notifications";
import { initials } from "@/components/account/session";
import { ILLUSTRATIVE_NOTE, NAV, ROLE_HOME, ROLE_LABEL, isActive, splitForTabs, type NavItem } from "./nav";
import { PublicHeader } from "./public-header";
import { RAIL_KEY, RAIL_WIDE_QUERY } from "./shell-boot";
import { Wordmark } from "./wordmark";

/**
 * One shell for all three roles, two faces:
 * - Signed out: a website top bar (PublicHeader) over the page, no rail, no tab bar.
 * - Signed in: phone = content + bottom tab bar (+ "More" sheet when a role has more
 *   than five places); 768px+ = a left rail that collapses to icons or opens to icon +
 *   label rows (html[data-rail]; collapsed below 1536px unless the person chose).
 * Until the browser store loads, both faces are in the markup and html[data-auth]
 * (set before paint by shell-boot.ts) shows the right one, so nothing jumps. The
 * content column is `.page-col` (globals.css): 72rem, growing on wide screens.
 */
export function AppShell({ role: roleProp, children }: { role: Role | "auto"; children: ReactNode }) {
  const db = useDb();
  useNow(); // keeps time-driven rules (hold expiry, overdue) applied while any page is open
  const user = db ? currentUser(db) : null;
  // "auto": account pages (profile, notifications) wear the signed-in person's own shell.
  const role: Role = roleProp === "auto" ? (user?.role ?? "traveler") : roleProp;
  const [bellOpen, setBellOpen] = useState(false);
  const unread: Badges = {};
  if (db && user) {
    unread["/notifications"] = db.notifications.filter((n) => n.userId === user.id && !n.read).length;
    if (role === "organizer" && user.role === "organizer") {
      unread["/organizer/requests"] = organizerRequests(db, user.id).length;
      unread["/organizer/receipts"] = organizerReceipts(db, user.id).length;
      unread["/organizer/refunds"] = organizerRefunds(db, user.id).open.length;
      unread["/organizer/disputes"] = disputesAwaitingReply(db, user.id);
      unread["/organizer/messages"] = threadsAwaitingReply(organizerThreads(db, user.id), user.id);
    }
    if (role === "admin" && user.role === "admin") {
      const ov = adminOverview(db);
      unread["/admin/organizers"] = ov.organizersPending;
      unread["/admin/listings"] = ov.listingsPending;
      unread["/admin/reports"] = ov.reportsOpen;
    }
  }
  const items = NAV[role];
  const home = role === "traveler" ? "/" : ROLE_HOME[role];
  const bellCount = unread["/notifications"] ?? 0;
  const openBell = () => setBellOpen(true);
  const router = useRouter();
  const signOut = () => {
    repo.signOut();
    router.push("/trips");
  };
  // "pending" until the store loads: both faces render and CSS (html[data-auth]) picks one.
  const mode: "pending" | "app" | "public" = db === null ? "pending" : user ? "app" : "public";
  useLayoutEffect(() => {
    if (mode !== "pending") document.documentElement.dataset.auth = mode === "public" ? "out" : "in";
  }, [mode]);

  return (
    <div className="app-shell">
      {mode !== "public" ? (
        <Rail
          role={role}
          items={items}
          unread={unread}
          home={home}
          userName={user?.name ?? null}
          ready={db !== null}
          bell={<BellButton count={bellCount} onClick={openBell} />}
          onSignOut={signOut}
        />
      ) : null}

      <div className="flex min-h-dvh min-w-0 flex-col">
        {mode !== "app" ? <PublicHeader className="public-only" /> : null}
        {mode !== "public" ? (
          <header className="app-only flex min-h-[3.75rem] items-center justify-between gap-2 border-b border-line px-4 py-2 md:hidden">
            <span className="flex min-w-0 items-center gap-2">
              <Wordmark href={home} />
              {role !== "traveler" && user ? (
                <span className="rounded-sm border border-line-2 px-1.5 py-0.5 text-xs font-semibold text-ink-2">{ROLE_LABEL[role]}</span>
              ) : null}
            </span>
            {user ? <BellButton count={bellCount} onClick={openBell} className="-mr-2" /> : null}
          </header>
        ) : null}

        <main
          id="main"
          tabIndex={-1}
          className="flex-1 px-4 pt-5 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+1.5rem)] focus:outline-none sm:px-6 md:px-8 md:pt-8 md:pb-10 xl:px-12"
        >
          <div className="page-col">{children}</div>
          {/* Hidden by CSS while the page shows a loading shape (`main:has([aria-busy])`): otherwise the
              footer sits in view under the short skeleton and is pushed down when the real content
              arrives (a layout shift). Appearing below the content shifts nothing. */}
          <Footer signedIn={user !== null} onSignOut={signOut} />
        </main>
      </div>

      <Suspense fallback={null}>
        <RouteFocus />
      </Suspense>
      {mode !== "public" ? (
        <div className="app-only contents">
          <Suspense fallback={<TabBar items={items} pathname={null} unread={unread} onSignOut={signOut} signedIn={user !== null} />}>
            <TabBarLive items={items} unread={unread} onSignOut={signOut} signedIn={user !== null} />
          </Suspense>
        </div>
      ) : null}
      <NotificationSheet open={bellOpen} onClose={() => setBellOpen(false)} />
    </div>
  );
}

function Footer({ signedIn, onSignOut }: { signedIn: boolean; onSignOut: () => void }) {
  const link = "inline-flex min-h-11 items-center font-semibold text-harbor";
  return (
    <footer className="app-footer page-col mt-14 border-t border-line pt-4 text-sm text-ink-3">
      <p>{ILLUSTRATIVE_NOTE}</p>
      <p className="mt-1">
        Lakbay never handles money. You pay the organizer directly by GCash or bank transfer, then upload the
        receipt here.
      </p>
      <nav aria-label="Footer" className="mt-2">
        <ul className="flex flex-wrap gap-x-5">
          <li>
            <Link href="/help" className={link}>
              Help
            </Link>
          </li>
          {signedIn ? (
            <>
              <li>
                <Link href="/profile" className={link}>
                  Profile
                </Link>
              </li>
              <li>
                <button type="button" onClick={onSignOut} className={cx(link, "border-0 bg-transparent p-0")}>
                  Sign out
                </button>
              </li>
            </>
          ) : (
            <li>
              <Link href="/login" className={link}>
                Sign in
              </Link>
            </li>
          )}
        </ul>
      </nav>
    </footer>
  );
}

function NavBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-harbor-ink px-1 font-mono text-[0.6875rem] font-semibold leading-none text-white",
        className,
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

/** Counts per nav href: unread notifications, and the organizer's waiting queues. */
type Badges = Record<string, number>;

function countFor(item: NavItem, badges: Badges): number {
  return badges[item.href] ?? 0;
}

function srUnread(item: NavItem, unread: Badges) {
  const n = countFor(item, unread);
  if (n <= 0) return null;
  return <span className="sr-only">, {n} {item.href.endsWith("/notifications") ? "unread" : "waiting"}</span>;
}

/**
 * Rail width (html[data-rail]). The boot script sets it before paint from the saved choice
 * (RAIL_KEY) or the viewport (expanded from 1536px); this store reads it after hydration
 * (null on the server and while hydrating, so markup never mismatches) and follows the
 * viewport while the person has not chosen.
 */
function savedRail(): string | null {
  try {
    const v = localStorage.getItem(RAIL_KEY);
    return v === "expanded" || v === "collapsed" ? v : null;
  } catch {
    return null;
  }
}
function subscribeRail(onChange: () => void) {
  const html = document.documentElement;
  const observer = new MutationObserver(onChange);
  observer.observe(html, { attributes: true, attributeFilter: ["data-rail"] });
  const wide = window.matchMedia(RAIL_WIDE_QUERY);
  const onViewport = () => {
    if (!savedRail()) html.dataset.rail = wide.matches ? "expanded" : "collapsed";
  };
  wide.addEventListener("change", onViewport);
  return () => {
    observer.disconnect();
    wide.removeEventListener("change", onViewport);
  };
}
function useRailExpanded(): [expanded: boolean | null, toggle: () => void] {
  const expanded = useSyncExternalStore(
    subscribeRail,
    () => document.documentElement.dataset.rail === "expanded",
    () => null,
  );
  const toggle = () => {
    const next = document.documentElement.dataset.rail === "expanded" ? "collapsed" : "expanded";
    document.documentElement.dataset.rail = next;
    try {
      localStorage.setItem(RAIL_KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this page view.
    }
  };
  return [expanded, toggle];
}

/** A rail row: icon only when collapsed (the label stays for screen readers and as a tooltip), icon + label when open. */
const railRow =
  "flex min-h-11 w-full items-center justify-center gap-3 rounded-md px-2 py-2 text-[0.9375rem] rail-open:justify-start rail-open:px-3";
const railLabel =
  "rail-label sr-only whitespace-nowrap rail-open:not-sr-only rail-open:min-w-0 rail-open:flex-1 rail-open:truncate";

type Tip = (label: string) => string | undefined;

function Rail({
  role,
  items,
  unread,
  home,
  userName,
  ready,
  bell,
  onSignOut,
}: {
  role: Role;
  items: NavItem[];
  unread: Badges;
  home: string;
  userName: string | null;
  ready: boolean;
  bell: ReactNode;
  onSignOut: () => void;
}) {
  const [expanded, toggle] = useRailExpanded();
  // Tooltips only while labels are hidden.
  const tip: Tip = (label) => (expanded ? undefined : label);

  return (
    <aside className="app-only sticky top-0 hidden h-dvh flex-col overflow-hidden border-r border-line bg-paper-2 md:flex">
      <div className="flex flex-col items-center gap-2 px-2 pb-4 pt-5 rail-open:items-start rail-open:px-4">
        <span className="rail-open:hidden">
          <Wordmark href={home} compact />
        </span>
        <span className="rail-label hidden rail-open:block">
          <Wordmark href={home} />
        </span>
        {/* Organizer and admin layouts know their role on the server: show the label before the store loads too. */}
        {role !== "traveler" && (userName || !ready) ? (
          <span className="whitespace-nowrap rounded-sm border border-line-2 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-2 rail-open:text-xs">
            {ROLE_LABEL[role]}
          </span>
        ) : null}
        {/* The bell's slot is reserved before the store loads, so the nav below never jumps when it appears. */}
        <span className="flex min-h-11 items-center">{ready && userName ? bell : null}</span>
      </div>
      <nav id="rail-nav" aria-label="Main" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pt-1 pb-4 rail-open:px-3">
        <Suspense fallback={<RailList items={items} unread={unread} pathname={null} tip={tip} />}>
          <RailListLive items={items} unread={unread} tip={tip} />
        </Suspense>
      </nav>
      <div className="flex flex-col gap-0.5 border-t border-line px-2 py-2 rail-open:px-3">
        {userName ? (
          <>
            <Link href="/profile" title={tip(userName)} className={cx(railRow, "nav-item hover:bg-card")}>
              <span
                aria-hidden="true"
                className="grid size-7 flex-none place-items-center rounded-full bg-harbor-wash font-mono text-xs font-semibold text-harbor-ink"
              >
                {initials(userName)}
              </span>
              <span className={cx(railLabel, "text-sm leading-tight")}>
                <span className="sr-only">Signed in as </span>
                <span className="block truncate font-semibold text-ink-2">{userName}</span>
                <span className="block text-xs" aria-hidden="true">
                  Profile
                </span>
                <span className="sr-only">, open your profile</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={onSignOut}
              title={tip("Sign out")}
              className={cx(railRow, "nav-item border-0 bg-transparent hover:bg-card")}
            >
              <Icon name="door" size={22} className="flex-none" />
              <span className={railLabel}>Sign out</span>
            </button>
          </>
        ) : null}
        {/* 44px target, aria-expanded, a visible label when open and a tooltip when collapsed. */}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={expanded ?? undefined}
          aria-controls="rail-nav"
          title={expanded === null ? undefined : expanded ? "Collapse menu" : "Expand menu"}
          className={cx(railRow, "nav-item border-0 bg-transparent hover:bg-card")}
        >
          <Icon name="rail-expand" size={22} className="flex-none rail-open:hidden" />
          <Icon name="rail-collapse" size={22} className="hidden flex-none rail-open:block" />
          <span className="sr-only rail-open:hidden">Expand menu</span>
          <span className="rail-label hidden whitespace-nowrap rail-open:inline">Collapse menu</span>
        </button>
      </div>
    </aside>
  );
}

/** After a client-side navigation, start keyboard focus at the new page's content. */
function RouteFocus() {
  const pathname = usePathname();
  const prev = useRef(pathname);
  useEffect(() => {
    if (prev.current === pathname) return;
    prev.current = pathname;
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}

function RailListLive({ items, unread, tip }: { items: NavItem[]; unread: Badges; tip: Tip }) {
  return <RailList items={items} unread={unread} tip={tip} pathname={usePathname()} />;
}

/**
 * The current place is strong at both widths: harbor-wash fill, a 3px harbor bar on the
 * inner edge, bold harbor-ink label (.nav-item + .rail-item) and aria-current="page".
 * Parents stay current on child routes (isActive). Badges sit on the icon when collapsed
 * and at the row's end when open.
 */
function RailList({ items, unread, pathname, tip }: { items: NavItem[]; unread: Badges; pathname: string | null; tip: Tip }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => {
        const on = pathname !== null && isActive(item, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={on ? "page" : undefined}
              title={tip(item.label)}
              className={cx(
                railRow,
                "nav-item rail-item before:left-0 before:top-2 before:bottom-2 before:w-[3px]",
                !on && "hover:bg-card",
              )}
            >
              <span className="relative flex-none">
                <Icon name={item.icon} size={22} />
                <NavBadge count={countFor(item, unread)} className="absolute -right-2.5 -top-1.5 rail-open:hidden" />
              </span>
              <span className={railLabel}>
                {item.label}
                {srUnread(item, unread)}
              </span>
              <NavBadge count={countFor(item, unread)} className="hidden rail-open:grid" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

type TabBarProps = { items: NavItem[]; unread: Badges; signedIn: boolean; onSignOut: () => void };

function TabBarLive(props: TabBarProps) {
  return <TabBar {...props} pathname={usePathname()} />;
}

function TabBar({ items, pathname, unread, signedIn, onSignOut }: TabBarProps & { pathname: string | null }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { tabs, more } = splitForTabs(items);
  const moreActive = pathname !== null && more.some((i) => isActive(i, pathname));
  const cell =
    "nav-item flex min-w-0 flex-[1_1_auto] flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium before:inset-x-[28%] before:top-0 before:h-[3px]";

  return (
    <>
      <nav
        aria-label="Main"
        className="tab-bar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[var(--safe-bottom)] shadow-[0_-1px_8px_-4px_oklch(0.24_0.025_230/0.15)] md:hidden"
      >
        <ul className="flex h-[var(--tabbar-h)] items-stretch">
          {tabs.map((item) => {
            const on = pathname !== null && isActive(item, pathname);
            return (
              <li key={item.href} className="flex min-w-0 flex-[1_1_auto]">
                <Link href={item.href} aria-current={on ? "page" : undefined} className={cx(cell, "w-full")}>
                  <span className="relative">
                    <Icon name={item.icon} size={22} />
                    <NavBadge
                      count={countFor(item, unread)}
                      className="absolute -right-2.5 -top-1.5"
                    />
                  </span>
                  <span className="whitespace-nowrap">
                    {item.label}
                    {srUnread(item, unread)}
                  </span>
                </Link>
              </li>
            );
          })}
          {more.length > 0 ? (
            <li className="flex min-w-0 flex-[1_1_auto]">
              <button
                type="button"
                className={cx(cell, "w-full border-0 bg-transparent")}
                data-current={moreActive || undefined}
                aria-haspopup="dialog"
                onClick={() => setMoreOpen(true)}
              >
                <span className="relative">
                  <Icon name="more" size={22} />
                  <NavBadge count={more.reduce((n, i) => n + countFor(i, unread), 0)} className="absolute -right-2.5 -top-1.5" />
                </span>
                <span>
                  More
                  {more.some((i) => countFor(i, unread) > 0) ? <span className="sr-only">, items waiting inside</span> : null}
                  {moreActive ? <span className="sr-only">, current section inside</span> : null}
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      </nav>
      {more.length > 0 ? (
        <Sheet
          open={moreOpen}
          onClose={() => setMoreOpen(false)}
          title="More"
          footer={
            signedIn ? (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
              >
                <Icon name="door" size={18} />
                Sign out
              </button>
            ) : undefined
          }
        >
          <ul className="-mx-2 flex flex-col">
            {more.map((item) => {
              const on = pathname !== null && isActive(item, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={on ? "page" : undefined}
                    onClick={() => setMoreOpen(false)}
                    className="nav-item flex min-h-12 items-center gap-3 rounded-md px-3 text-base before:left-0 before:top-1/4 before:bottom-1/4 before:w-[3px]"
                  >
                    <Icon name={item.icon} size={22} />
                    <span className="flex-1">
                      {item.label}
                      {srUnread(item, unread)}
                    </span>
                    <NavBadge count={countFor(item, unread)} />
                    <Icon name="chevron-right" size={18} className="text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Sheet>
      ) : null}
    </>
  );
}
