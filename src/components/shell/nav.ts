import type { IconName } from "@/components/ui/icon";
import type { Role } from "@/lib/db/repo";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Shown in the phone tab bar. The rest go in "More". Max 4 when a role has more than 5. */
  primary?: boolean;
  /** Match only the exact path (role overview pages). */
  exact?: boolean;
}

/** One shell, three nav configs. Order = rail order. */
export const NAV: Record<Role, NavItem[]> = {
  traveler: [
    { href: "/trips", label: "Trips", icon: "compass", primary: true },
    { href: "/bookings", label: "Bookings", icon: "ticket", primary: true },
    { href: "/messages", label: "Messages", icon: "chat", primary: true },
    { href: "/notifications", label: "Notifications", icon: "bell", primary: true },
    { href: "/profile", label: "Profile", icon: "user", primary: true },
  ],
  organizer: [
    // Phone tabs: what an organizer answers every day (the overview, the two queues, and
    // travelers' questions). Packages are edited now and then, so they sit under More.
    { href: "/organizer", label: "Overview", icon: "grid", primary: true, exact: true },
    { href: "/organizer/requests", label: "Requests", icon: "inbox", primary: true },
    { href: "/organizer/receipts", label: "Receipts", icon: "receipt", primary: true },
    { href: "/organizer/messages", label: "Messages", icon: "chat", primary: true },
    { href: "/organizer/packages", label: "Packages", icon: "package" },
    { href: "/organizer/departures", label: "Departures", icon: "departures" },
    { href: "/organizer/refunds", label: "Refunds", icon: "refund" },
    { href: "/organizer/disputes", label: "Disputes", icon: "flag" },
    { href: "/organizer/announcements", label: "Announcements", icon: "megaphone" },
    { href: "/organizer/reviews", label: "Reviews", icon: "star" },
    { href: "/organizer/settings", label: "Settings", icon: "settings" },
  ],
  admin: [
    { href: "/admin", label: "Overview", icon: "grid", primary: true, exact: true },
    { href: "/admin/organizers", label: "Organizers", icon: "shield", primary: true },
    { href: "/admin/listings", label: "Listings", icon: "list", primary: true },
    { href: "/admin/reports", label: "Reports", icon: "flag", primary: true },
    { href: "/admin/users", label: "Users", icon: "users", primary: true },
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
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Phone tab bar: all items if they fit in 5, else the primary four plus "More". */
export function splitForTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  if (items.length <= 5) return { tabs: items, more: [] };
  return { tabs: items.filter((i) => i.primary).slice(0, 4), more: items.filter((i) => !i.primary) };
}

export { ILLUSTRATIVE_NOTE } from "@/lib/db/repo";
