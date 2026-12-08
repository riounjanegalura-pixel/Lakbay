"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  adminOverview,
  currentUser,
  adminReceipts,
  adminRefunds,
  organizerRefundTurns,
  disputesAwaitingReply,
  organizerRefunds,
  organizerProfile,
  organizerRequests,
  organizerThreads,
  travelerInbox,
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
import { ILLUSTRATIVE_NOTE, NAV, ROLE_HOME, ROLE_LABEL, isActive, splitForTabs, type NavItem } from "./nav";
import { PublicHeader } from "./public-header";
import { AppSidebar } from "./app-sidebar";
import { InitialsTile, VerifiedLine } from "./account-menu";
import { accountLine, isVerifiedOrganizer } from "./account-menu-model";
import { SidebarProvider } from "@/components/shadcn/sidebar";
import { RAIL_KEY, RAIL_WIDE_QUERY } from "./shell-boot";
import { LogoMark, Wordmark } from "./wordmark";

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
  const [railOpen, setRailOpen] = useRailExpanded();
  const unread: Badges = {};
  if (db && user) {
    unread["/notifications"] = db.notifications.filter((n) => n.userId === user.id && !n.read).length;
    if (role === "traveler" && user.role === "traveler")
      unread["/messages"] = travelerInbox(db, user.id).reduce((n, r) => n + r.unread, 0);
    if (role === "organizer" && user.role === "organizer") {
      unread["/organizer/requests"] = organizerRequests(db, user.id).length;
      unread["/organizer/refunds"] = organizerRefundTurns(organizerRefunds(db, user.id).open).length;
      unread["/organizer/disputes"] = disputesAwaitingReply(db, user.id);
      unread["/organizer/messages"] = threadsAwaitingReply(organizerThreads(db, user.id), user.id);
    }
    if (role === "admin" && user.role === "admin") {
      const ov = adminOverview(db);
      unread["/admin/receipts"] = adminReceipts(db).length;
      unread["/admin/organizers"] = ov.organizersPending;
      unread["/admin/refunds"] = adminRefunds(db).open.filter((r) => r.refund.status === "organizer_approved" || !r.view.booking.release).length;
      unread["/admin/listings"] = ov.listingsPending;
      unread["/admin/reports"] = ov.reportsOpen;
    }
  }
  const items = NAV[role];
  const home = role === "traveler" ? "/" : ROLE_HOME[role];
  const bellCount = unread["/notifications"] ?? 0;
  // The account belongs to the person (their own role), whichever shell the page wears.
  const organizer = db && user?.role === "organizer" ? organizerProfile(db, user.id) : null;
  const account: Account | null = user
    ? {
        name: user.name,
        line: accountLine(user.role, organizer),
        verified: isVerifiedOrganizer(user.role, organizer),
      }
    : null;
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
    // shadcn/ui SidebarProvider: open state is the saved rail choice (set before paint by
    // shell-boot.ts), so a collapsed sidebar stays collapsed across pages and visits.
    <SidebarProvider open={railOpen ?? true} onOpenChange={setRailOpen} className="app-shell">
      {mode !== "public" ? (
        <AppSidebar
          role={role}
          items={items}
          unread={unread}
          home={home}
          user={user}
          organizer={organizer}
          onSignOut={signOut}
          onOpenNotifications={openBell}
        />
      ) : null}

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        {mode !== "app" ? <PublicHeader className="public-only" /> : null}
        {mode !== "public" ? (
          <header className="app-only flex min-h-[3.75rem] items-center justify-between gap-2 border-b border-line px-4 py-2 md:hidden">
            {role === "organizer" && user?.role === "organizer" && account ? (
              // Organizer: their business is the place they work in, so it names the bar.
              <Link
                href={home}
                aria-label={`${account.line}, Organizer home`}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-sm text-ink no-underline"
              >
                <LogoMark size={32} className="flex-none" />
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate font-display text-[0.9375rem] font-bold" title={account.line}>
                    {account.line}
                  </span>
                  <span className="text-[0.8125rem] text-ink-3">{ROLE_LABEL.organizer}</span>
                </span>
              </Link>
            ) : (
              <span className="flex min-w-0 items-center gap-2">
                <Wordmark href={home} />
                {role !== "traveler" && user ? (
                  <span className="rounded-sm border border-line-2 px-1.5 py-0.5 text-xs font-semibold text-ink-2">{ROLE_LABEL[role]}</span>
                ) : null}
              </span>
            )}
            {/* Travelers have Notifications in the tab bar, so no second bell. */}
            {user && role !== "traveler" ? <BellButton count={bellCount} onClick={openBell} className="-mr-2 flex-none" /> : null}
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
          <Footer signedIn={user !== null} onSignOut={signOut} phoneLinks={splitForTabs(items).more.length === 0} />
        </main>
      </div>

      <Suspense fallback={null}>
        <RouteFocus />
      </Suspense>
      {mode !== "public" ? (
        <div className="app-only contents">
          <Suspense fallback={<TabBar items={items} pathname={null} unread={unread} onSignOut={signOut} account={account} />}>
            <TabBarLive items={items} unread={unread} onSignOut={signOut} account={account} />
          </Suspense>
        </div>
      ) : null}
      <NotificationSheet open={bellOpen} onClose={() => setBellOpen(false)} />
    </SidebarProvider>
  );
}

/**
 * The sample-data and no-money lines on every page. Signed out it also links Help and Sign in.
 * Signed in, Help, Profile and Sign out live in the sidebar's account menu (768px+) and the
 * phone More sheet. A phone role with no More sheet (traveler, admin: five tabs) keeps them
 * here below 768px, or Help and Sign out would have no way in on a phone.
 */
function Footer({ signedIn, onSignOut, phoneLinks }: { signedIn: boolean; onSignOut: () => void; phoneLinks: boolean }) {
  const link = "inline-flex min-h-11 items-center font-semibold text-harbor";
  if (signedIn && !phoneLinks) return <FooterNotes />;
  return (
    <FooterNotes>
      <nav aria-label="Footer" className={cx("mt-2", signedIn && "md:hidden")}>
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
    </FooterNotes>
  );
}

function FooterNotes({ children }: { children?: ReactNode }) {
  return (
    <footer className="app-footer page-col mt-14 border-t border-line pt-4 text-sm text-ink-3">
      <p>{ILLUSTRATIVE_NOTE}</p>
      <p className="mt-1">
        Lakbay holds your payment and releases it to the organizer later. Capstone demo: QR payments charge ₱1,
        whatever the price shown.
      </p>
      {children}
    </footer>
  );
}

/** Who is signed in, as the account button and the More sheet show it. */
type Account = { name: string; line: string; verified: boolean };

/** Help at the end of the phone More sheet (the signed-in footer no longer links it). */
const HELP_ITEM: NavItem = { href: "/help", label: "Help", icon: "info" };

function NavBadge({ count, alert, className }: { count: number; alert?: boolean; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full px-1 font-mono text-[0.6875rem] font-semibold leading-none text-white",
        alert ? "bg-danger" : "bg-harbor-ink",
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
  return <span className="sr-only">, {n} {item.href.endsWith("/notifications") || item.href === "/messages" ? "unread" : "waiting"}</span>;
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
function useRailExpanded(): [expanded: boolean | null, toggle: (open?: boolean) => void] {
  const expanded = useSyncExternalStore(
    subscribeRail,
    () => document.documentElement.dataset.rail === "expanded",
    () => null,
  );
  const toggle = (open?: boolean) => {
    const wasOpen = document.documentElement.dataset.rail === "expanded";
    const next = (open ?? !wasOpen) ? "expanded" : "collapsed";
    document.documentElement.dataset.rail = next;
    try {
      localStorage.setItem(RAIL_KEY, next);
    } catch {
      // Storage blocked: the choice lasts for this page view.
    }
  };
  return [expanded, toggle];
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

type TabBarProps = { items: NavItem[]; unread: Badges; account: Account | null; onSignOut: () => void };

function TabBarLive(props: TabBarProps) {
  return <TabBar {...props} pathname={usePathname()} />;
}

function TabBar({ items, pathname, unread, account, onSignOut }: TabBarProps & { pathname: string | null }) {
  const signedIn = account !== null;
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
                      alert={item.href === "/messages"}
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
          {account ? (
            // Who is signed in, the same block as the sidebar's account menu; opens Profile.
            <Link
              href="/profile"
              aria-current={pathname === "/profile" ? "page" : undefined}
              onClick={() => setMoreOpen(false)}
              className="mb-3 flex items-center gap-3 rounded-lg border border-line bg-card p-3 text-ink no-underline"
            >
              <InitialsTile name={account.name} size="lg" />
              <span className="grid min-w-0 flex-1 leading-snug">
                <span className="truncate font-bold">{account.name}</span>
                <span className="truncate text-sm text-ink-2">{account.line}</span>
                {account.verified ? <VerifiedLine /> : null}
                <span className="sr-only">, open your profile</span>
              </span>
              <Icon name="chevron-right" size={18} className="flex-none text-ink-3" />
            </Link>
          ) : null}
          <ul className="-mx-2 flex flex-col">
            {[...more, HELP_ITEM].map((item) => {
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
