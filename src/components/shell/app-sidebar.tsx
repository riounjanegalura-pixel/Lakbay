"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/shadcn/sidebar";
import { Icon } from "@/components/ui/icon";
import type { Role, User } from "@/lib/db/repo";
import { AccountMenu } from "./account-menu";
import { type AccountOrganizer } from "./account-menu-model";
import { ROLE_LABEL, isActive, type NavItem } from "./nav";

/** Counts per nav href (unread notifications, the organizer's and admin's waiting queues). */
export type Badges = Record<string, number>;

/** Items in nav order, gathered into their groups (first appearance sets the group's place). */
function groupsOf(items: NavItem[]): { label: string | null; items: NavItem[] }[] {
  const out: { label: string | null; items: NavItem[] }[] = [];
  for (const item of items) {
    const label = item.group ?? null;
    const last = out[out.length - 1];
    if (last && last.label === label) last.items.push(item);
    else out.push({ label, items: [item] });
  }
  return out;
}

/**
 * The signed-in sidebar, built from shadcn/ui's Sidebar (collapsible to icons, tooltips when
 * collapsed, Ctrl/Cmd+B to toggle, the rail edge toggles too). Header: the brand and the
 * collapse trigger. Content: Notifications (for roles whose nav has no Notifications place),
 * then the role's places in labelled groups; collapsed, a divider line stands in for each label.
 * Footer: the account button and its menu (Profile, Business settings, Help, Sign out).
 * Phones keep the bottom tab bar instead.
 */
export function AppSidebar({
  role,
  items,
  unread,
  home,
  user,
  organizer,
  credit,
  onSignOut,
  onOpenNotifications,
}: {
  role: Role;
  items: NavItem[];
  unread: Badges;
  home: string;
  /** The signed-in person, or null while the store loads. Their own role drives the account menu. */
  user: Pick<User, "name" | "role"> | null;
  organizer: AccountOrganizer | null;
  /** "Lakbay credit ₱X" for a traveler holding credit, else null. */
  credit: string | null;
  onSignOut: () => void;
  onOpenNotifications: () => void;
}) {
  // Profile and Business settings live in the account menu, not among the places.
  // Notifications is the first row for every role, so it is left out of the groups below.
  const navItems = items.filter((i) => !i.accountMenu && i.href !== "/notifications");

  return (
    <Sidebar collapsible="icon" className="app-sidebar">
      <SidebarHeader className="h-16 flex-row items-center gap-1 border-b border-sidebar-border group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:py-3">
        <SidebarMenu className="min-w-0 flex-1">
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={`Lakbay ${ROLE_LABEL[role]}`}>
              <Link href={home} className="no-underline">
                <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-md bg-[oklch(0.99_0.006_85)] text-[oklch(0.3_0.06_228)]">
                  <Icon name="ticket" size={18} />
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate font-display text-[0.9375rem] font-bold text-ink">Lakbay</span>
                  <span className="truncate text-xs text-ink-3">{ROLE_LABEL[role]}</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        {/* shadcn's SidebarTrigger (aria-label, Ctrl/Cmd+B works anywhere). */}
        <SidebarTrigger className="size-9 pointer-coarse:size-11 flex-none text-ink-3 hover:bg-card hover:text-ink" title="Collapse or expand the sidebar (Ctrl+B)" />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="pt-2 pb-1">
            <SidebarGroupContent>
              {/* In the markup from the first render (the count fills in when the store loads), so nothing jumps. */}
              <NotificationsRow count={unread["/notifications"] ?? 0} onOpen={onOpenNotifications} />
            </SidebarGroupContent>
          </SidebarGroup>
        <Suspense fallback={<NavGroups items={navItems} unread={unread} pathname={null} />}>
          <NavGroupsLive items={navItems} unread={unread} />
        </Suspense>
      </SidebarContent>

      {/* Height reserved while the store loads, so the places above never shift. */}
      <SidebarFooter className="min-h-16 border-t border-sidebar-border">
        {credit ? (
          <Link
            href="/wallet"
            className="block rounded-md px-2 py-1 text-sm font-semibold text-ink-2 no-underline hover:bg-card hover:text-ink group-data-[collapsible=icon]:hidden"
          >
            {credit}
          </Link>
        ) : null}
        {user ? <AccountMenu user={user} role={user.role} organizer={organizer} onSignOut={onSignOut} /> : null}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** A count riding on the icon, shown only when the sidebar is collapsed. */
function IconCount({ n, alert }: { n: number; alert?: boolean }) {
  if (n <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className={`absolute -right-2 -top-1.5 hidden h-4 min-w-4 place-items-center rounded-full px-1 font-mono text-[0.625rem] font-semibold leading-none group-data-[collapsible=icon]:grid ${alert ? "bg-danger text-white" : "bg-sun text-white"}`}
    >
      {n > 9 ? "9+" : n}
    </span>
  );
}

/** A count at the row's end when the sidebar is open (shadcn hides it when collapsed). */
function RowCount({ n, alert }: { n: number; alert?: boolean }) {
  if (n <= 0) return null;
  return (
    <SidebarMenuBadge
      aria-hidden="true"
      className={`top-1/2! -translate-y-1/2 rounded-full font-mono text-[0.6875rem] text-white peer-hover/menu-button:text-white peer-data-[active=true]/menu-button:text-white ${alert ? "bg-danger" : "bg-sun"}`}
    >
      {n > 9 ? "9+" : n}
    </SidebarMenuBadge>
  );
}

/**
 * Notifications for organizers and admins (travelers have it among their places). Opens the
 * existing NotificationSheet, like the phone header's bell; screen readers hear the unread count.
 */
function NotificationsRow({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={onOpen}
          aria-haspopup="dialog"
          tooltip={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
          className="h-10 text-[0.9375rem] text-ink-2"
        >
          <span className="relative flex-none">
            <Icon name="bell" size={18} />
            <IconCount n={count} />
          </span>
          <span>
            Notifications
            {count > 0 ? <span className="sr-only">, {count} unread</span> : null}
          </span>
        </SidebarMenuButton>
        <RowCount n={count} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function NavGroupsLive({ items, unread }: { items: NavItem[]; unread: Badges }) {
  return <NavGroups items={items} unread={unread} pathname={usePathname()} />;
}

/**
 * shadcn SidebarGroup + SidebarGroupLabel per group ("Daily work", "Trips", ...). Collapsed,
 * the labels go (they would be clipped under the icons) and a short SidebarSeparator divides
 * the groups. `afterRow`: a row (Notifications) sits above the first group, so it gets one too.
 */
function NavGroups({ items, unread, pathname }: { items: NavItem[]; unread: Badges; pathname: string | null }) {
  return (
    <>
      {groupsOf(items).map((g, gi) => (
        <SidebarGroup key={g.label ?? gi} className="py-1">
          <SidebarSeparator className="mx-auto mb-1 hidden bg-line-2 group-data-[collapsible=icon]:block data-[orientation=horizontal]:w-7" />
          {g.label ? (
            <SidebarGroupLabel className="text-ink-3 group-data-[collapsible=icon]:hidden">{g.label}</SidebarGroupLabel>
          ) : null}
          <SidebarGroupContent>
            <NavRows items={g.items} unread={unread} pathname={pathname} />
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}

/**
 * One SidebarMenuButton per place. The current place has the harbor-wash fill, bold harbor-ink
 * label and aria-current="page". Counts show at the row's end when open and on the icon when
 * collapsed; screen readers hear them as words.
 */
function NavRows({ items, unread, pathname }: { items: NavItem[]; unread: Badges; pathname: string | null }) {
  return (
    <SidebarMenu>
      {items.map((item) => {
        const on = pathname !== null && isActive(item, pathname);
        const n = unread[item.href] ?? 0;
        const messages = item.href === "/messages";
        const what = item.href.endsWith("/notifications") || messages ? "unread" : "waiting";
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              asChild
              isActive={on}
              tooltip={n > 0 ? `${item.label}, ${n} ${what}` : item.label}
              className="h-10 text-[0.9375rem] text-ink-2 data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground"
            >
              <Link href={item.href} aria-current={on ? "page" : undefined} className="no-underline">
                <span className="relative flex-none">
                  <Icon name={item.icon} size={18} />
                  <IconCount n={n} alert={messages} />
                </span>
                <span>
                  {item.label}
                  {n > 0 ? (
                    <span className="sr-only">
                      , {n} {what}
                    </span>
                  ) : null}
                </span>
              </Link>
            </SidebarMenuButton>
            <RowCount n={n} alert={messages} />
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}
