"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { Role, User } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/surface";
import type { IconName } from "@/components/ui/icon";

export const HOME_FOR: Record<Role, string> = { traveler: "/trips", organizer: "/organizer", admin: "/admin" };

/** Only same-site paths survive a ?next= round trip ("//evil.test" and "https://…" do not). */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (/^\/(login|signup|forgot)(\/|\?|$)/.test(next)) return null;
  return next;
}

export function loginHref(next: string | null | undefined): string {
  const n = safeNext(next);
  return n ? `/login?next=${encodeURIComponent(n)}` : "/login";
}

export function signupHref(next: string | null | undefined): string {
  const n = safeNext(next);
  return n ? `/signup?next=${encodeURIComponent(n)}` : "/signup";
}

/** "Ana Reyes" → "Ana R." Other joiners and reviewers are shown this way, never by full name. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? "";
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * The screen shown instead of a page that needs an account. One clear action
 * (Sign in, orange), the alternative (Create an account), and the page the
 * person was on is kept as the return path.
 */
export function SignInGate({
  title,
  children,
  next,
  icon = "user",
  as = "h1",
}: {
  title: string;
  children: ReactNode;
  /** Return path after signing in. Defaults to the current path. */
  next?: string;
  icon?: IconName;
  as?: "h1" | "h2";
}) {
  const pathname = usePathname();
  const back = next ?? pathname;
  return (
    <EmptyState
      as={as}
      icon={icon}
      title={title}
      action={
        <>
          <ButtonLink href={loginHref(back)} variant="primary">
            Sign in
          </ButtonLink>
          <ButtonLink href={signupHref(back)} variant="secondary">
            Create an account
          </ButtonLink>
        </>
      }
    >
      <p>{children}</p>
    </EmptyState>
  );
}

/** For travelers only: what organizers and admins see instead of a traveler action. */
export function notTravelerText(user: User): string {
  return user.role === "organizer"
    ? `You are signed in as ${user.name}, an organizer. This is for travelers.`
    : `You are signed in as ${user.name}, an admin. This is for travelers.`;
}
