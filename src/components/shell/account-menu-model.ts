import type { IconName } from "@/components/ui/icon";
import type { Organizer, Role } from "@/lib/db/repo";
import { ROLE_LABEL, type NavItem } from "./nav";

/** The only organizer fields the account button reads. */
export type AccountOrganizer = Pick<Organizer, "brand" | "verification">;

/** Second line under the person's name: the business name for an organizer, else the role word. */
export function accountLine(role: Role, organizer: AccountOrganizer | null): string {
  const brand = role === "organizer" ? organizer?.brand.trim() : "";
  return brand || ROLE_LABEL[role];
}

/** "Verified organizer" shows only for a verified organizer: never for pending, unverified or rejected. */
export function isVerifiedOrganizer(role: Role, organizer: AccountOrganizer | null): boolean {
  return role === "organizer" && organizer?.verification === "verified";
}

export interface AccountMenuItem {
  href: string;
  label: string;
  icon: IconName;
  /** A short hint at the row's end (wide menus only). */
  hint?: string;
}

/** The account menu's links, in order. Sign out follows them, after a separator. */
export function accountMenuItems(role: Role): AccountMenuItem[] {
  return [
    { href: "/profile", label: "Profile", icon: "user" },
    ...(role === "organizer"
      ? [{ href: "/organizer/settings", label: "Business settings", icon: "settings" as const, hint: "Payment details, documents" }]
      : []),
    { href: "/help", label: "Help", icon: "info" },
  ];
}

/** Accessible name of the account button (also its tooltip when the sidebar is collapsed). */
export function accountLabel(name: string, role: Role, organizer: AccountOrganizer | null): string {
  const parts = [name, accountLine(role, organizer)];
  if (isVerifiedOrganizer(role, organizer)) parts.push("Verified organizer");
  return `Account menu for ${parts.join(", ")}`;
}

/** Roles with no Notifications place in their nav (organizer, admin) get a Notifications row in the sidebar. */
export function needsNotificationsRow(items: NavItem[]): boolean {
  return !items.some((i) => i.href === "/notifications");
}
