import type { IconName } from "@/components/ui/icon";
import type { Organizer, Role } from "@/lib/db/repo";
import { spendableCredits } from "@/lib/db/rules";
import type { Credit } from "@/lib/db/types";
import { formatPeso } from "@/lib/format";
import { ROLE_LABEL } from "./nav";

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

/** "Lakbay credit ₱X" for a traveler holding credit; null (shown nowhere) at zero or for other roles. */
export function creditLine(role: Role, balance: number): string | null {
  if (role !== "traveler" || !(balance > 0)) return null;
  return `Lakbay credit ${formatPeso(balance)}`;
}

/** The last day of the soonest-expiring credit the traveler can spend today (YYYY-MM-DD), else null. */
export function creditExpiry(credits: Credit[], travelerId: string, now: Date): string | null {
  const soonest = spendableCredits({ credits }, travelerId, now)
    .map((c) => c.expiresOn)
    .sort()[0];
  return soonest ?? null;
}
