"use client";

import Link from "next/link";
import { ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shadcn/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/shadcn/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/shadcn/tooltip";
import { initials } from "@/components/account/session";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import type { Role, User } from "@/lib/db/repo";
import {
  accountLabel,
  accountLine,
  accountMenuItems,
  isVerifiedOrganizer,
  type AccountOrganizer,
} from "./account-menu-model";

/** Initials on harbor-wash: the person's mark in the sidebar, the menu and the phone More sheet. */
export function InitialsTile({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid flex-none place-items-center rounded-md bg-harbor-wash font-mono font-semibold text-harbor-ink",
        size === "lg" ? "size-11 text-[0.8125rem]" : "size-8 text-xs",
      )}
    >
      {initials(name)}
    </span>
  );
}

/** "Verified organizer" with a check: a word and an icon, never colour alone. */
export function VerifiedLine({ className }: { className?: string }) {
  return (
    <span className={cx("flex items-center gap-1 text-[0.8125rem] font-semibold text-ok", className)}>
      <Icon name="check" size={14} />
      Verified organizer
    </span>
  );
}

const itemClass =
  "min-h-11 gap-3 rounded-md px-2.5 text-[0.9375rem] font-medium text-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-(--focus-ring) [&_svg:not([class*='text-'])]:text-ink-3";

/**
 * The signed-in person's account button at the sidebar foot (shadcn NavUser pattern on the
 * existing dropdown-menu). Open: initials, name, business or role, chevrons; "Verified organizer"
 * under it when true. Collapsed (icon rail): the initials only, with name and role as tooltip and
 * accessible name. The menu: who you are, then Profile, Business settings (organizers), Help,
 * a separator and Sign out in the danger tone. Radix gives Enter/Space/arrows, Escape returns focus.
 */
export function AccountMenu({
  user,
  role,
  organizer,
  onSignOut,
}: {
  user: Pick<User, "name">;
  role: Role;
  organizer: AccountOrganizer | null;
  onSignOut: () => void;
}) {
  const { state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const line = accountLine(role, organizer);
  const verified = isVerifiedOrganizer(role, organizer);
  const label = accountLabel(user.name, role, organizer);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          {/* The menu trigger is the outer slot, so the button's data-state and aria-expanded are the
              menu's (the tooltip's own data-state would otherwise overwrite them). Open = harbor wash. */}
          <Tooltip>
            <DropdownMenuTrigger asChild>
              <TooltipTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  aria-label={label}
                  className="h-auto min-h-12 gap-2.5 border border-line bg-card px-2 py-1.5 text-ink hover:bg-card group-data-[collapsible=icon]:min-h-0 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent aria-expanded:bg-harbor-wash!"
                >
                  <InitialsTile name={user.name} />
                  <span className="grid min-w-0 flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-bold" title={user.name}>
                      {user.name}
                    </span>
                    <span className="truncate text-[0.8125rem] text-ink-3" title={line}>
                      {line}
                    </span>
                  </span>
                  <ChevronsUpDown aria-hidden="true" className="size-4 flex-none text-ink-3" strokeWidth={1.75} />
                </SidebarMenuButton>
              </TooltipTrigger>
            </DropdownMenuTrigger>
            <TooltipContent side="right" align="center" hidden={!collapsed}>
              {user.name}, {line}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent
            side={collapsed ? "right" : "top"}
            align={collapsed ? "end" : "start"}
            sideOffset={8}
            className={cx(
              "w-(--radix-dropdown-menu-trigger-width) rounded-lg border-line-2 p-1.5 shadow-lift!",
              // Room for "Business settings" and its hint on one line.
              role === "organizer" ? "min-w-[22.5rem]" : "min-w-72",
            )}
          >
            <DropdownMenuLabel className="flex items-center gap-3 px-2.5 pt-2.5 pb-3 font-normal">
              <InitialsTile name={user.name} size="lg" />
              <span className="grid min-w-0 leading-snug">
                <span className="truncate text-[0.9375rem] font-bold text-ink">{user.name}</span>
                <span className="truncate text-[0.8125rem] text-ink-2">{line}</span>
                {verified ? <VerifiedLine className="mt-0.5" /> : null}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="mx-1 bg-line" />
            <DropdownMenuGroup>
              {accountMenuItems(role).map((item) => (
                <DropdownMenuItem key={item.href} asChild className={itemClass}>
                  <Link href={item.href} className="no-underline">
                    <Icon name={item.icon} size={18} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint ? <span className="flex-none text-xs text-ink-3">{item.hint}</span> : null}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="mx-1 bg-line" />
            <DropdownMenuItem variant="destructive" onSelect={onSignOut} className={cx(itemClass, "text-danger")}>
              <Icon name="door" size={18} />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {verified ? <VerifiedLine className="mx-1 mt-2 group-data-[collapsible=icon]:hidden" /> : null}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
