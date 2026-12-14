import type { IconName } from "@/components/ui/icon";
import type { Role } from "@/lib/db/repo";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Shown in the phone tab bar. The rest go in "More". Max 4 when a role has more than 5. */
  primary?: boolean;
  /** Other path prefixes that belong to this place. */
  also?: string[];
  /** Match only the exact path (role overview pages). */
  exact?: boolean;
  /** Sidebar section heading (shadcn-style groups). Items with the same group sit together. */
  group?: string;
  /** Lives in the account menu (sidebar footer), so it is filtered out of the sidebar's places. Phones still list it (tabs or More). */
  accountMenu?: boolean;
}

/** One shell, three nav configs. Order = rail order. */
export const NAV: Record<Role, NavItem[]> = {
  traveler: [
    { href: "/trips", label: "Trips", icon: "compass", primary: true, group: "Find and book", also: ["/saved", "/compare", "/organizers"] },
    { href: "/bookings", label: "Bookings", icon: "ticket", primary: true, group: "Find and book" },
    { href: "/messages", label: "Messages", icon: "chat", primary: true, group: "Inbox" },
    { href: "/notifications", label: "Notifications", icon: "bell", primary: true, group: "Inbox" },
    { href: "/wallet", label: "Lakbay credit", icon: "refund", group: "Account" },
    { href: "/profile", label: "Profile", icon: "user", primary: true, group: "Account", accountMenu: true },
  ],
  organizer: [
    // Phone tabs: what an organizer answers every day (the overview, the two queues, and
    // travelers' questions). Packages are edited now and then, so they sit under More.
    { href: "/organizer", label: "Overview", icon: "grid", primary: true, exact: true, group: "Daily work" },
    { href: "/organizer/requests", label: "Requests", icon: "inbox", primary: true, group: "Daily work" },
    { href: "/organizer/receipts", label: "Receipts", icon: "receipt", primary: true, group: "Daily work" },
    { href: "/organizer/messages", label: "Messages", icon: "chat", primary: true, group: "Daily work" },
    { href: "/organizer/packages", label: "Packages", icon: "package", group: "Trips" },
    { href: "/organizer/departures", label: "Departures", icon: "departures", group: "Trips" },
    { href: "/organizer/refunds", label: "Refunds", icon: "refund", group: "Trips" },
    { href: "/organizer/disputes", label: "Disputes", icon: "flag", group: "Trips" },
    { href: "/organizer/announcements", label: "Announcements", icon: "megaphone", group: "Joiners" },
    { href: "/organizer/reviews", label: "Reviews", icon: "star", group: "Joiners" },
    { href: "/organizer/settings", label: "Business settings", icon: "settings", group: "Account", accountMenu: true },
  ],
  admin: [
    { href: "/admin", label: "Overview", icon: "grid", primary: true, exact: true, group: "Daily work" },
    { href: "/admin/receipts", label: "Receipts", icon: "receipt", primary: true, group: "Daily work" },
    { href: "/admin/refunds", label: "Refunds", icon: "refund", group: "Daily work" },
    { href: "/admin/payouts", label: "Payouts", icon: "wallet", group: "Daily work" },
    { href: "/admin/organizers", label: "Organizers", icon: "shield", primary: true, group: "Review" },
    { href: "/admin/listings", label: "Listings", icon: "list", primary: true, group: "Review" },
    { href: "/admin/reports", label: "Reports", icon: "flag", primary: true, group: "Review" },
    { href: "/admin/users", label: "Users", icon: "users", group: "People" },
    { href: "/admin/audit", label: "Audit log", icon: "file", group: "People" },
  ],
};

/**
 * Signed-out visitors: a website top bar instead of the app rail and tabs. "How it works"
 * is the home page's #how section (the five booking steps); "For organizers" starts an account.
 */
export const PUBLIC_NAV: NavItem[] = [
  { href: "/trips", label: "Trips", icon: "compass" },
  { href: "/#how", label: "How it works", icon: "list" },
  { href: "/signup", label: "For organizers", icon: "package" },
  { href: "/help", label: "Help", icon: "info" },
];

export const ROLE_HOME: Record<Role, string> = {
  traveler: "/trips",
  organizer: "/organizer",
  admin: "/admin",
};

export const ROLE_LABEL: Record<Role, string> = {
  traveler: "Traveler",
  organizer: "Organizer",
  admin: "Admin",
};

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return [item.href, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Phone tab bar: all items if they fit in 5, else the first four primary ones plus "More".
 * "More" holds everything not on a tab (a fifth primary item must not fall through), except
 * Profile, which the sheet already shows as the signed-in person's block.
 */
export function splitForTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= 5) return { tabs: items, more: [] };
  const tabs = items.filter((i) => i.primary).slice(0, 4);
  return { tabs, more: items.filter((i) => !tabs.includes(i) && i.href !== "/profile") };
}
