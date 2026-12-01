"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { PUBLIC_NAV, isActive } from "./nav";
import { Wordmark } from "./wordmark";

/**
 * Signed-out visitors get a website top bar, not the app rail or tabs: wordmark, the
 * public links, then Sign in (outlined) and Sign up (the bar's one orange). Under
 * 1024px the links fold into a Menu button that opens the native-dialog sheet, the
 * same pattern as the signed-in More sheet. In flow, not sticky: it never covers focus.
 */
export function PublicHeader({ className }: { className?: string }) {
  return (
    <Suspense fallback={<PublicHeaderView pathname={null} className={className} />}>
      <PublicHeaderLive className={className} />
    </Suspense>
  );
}

function PublicHeaderLive({ className }: { className?: string }) {
  return <PublicHeaderView pathname={usePathname()} className={className} />;
}

function PublicHeaderView({ pathname, className }: { pathname: string | null; className?: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const on = (href: string) => pathname !== null && isActive({ href, label: "", icon: "compass" }, pathname);

  return (
    <header className={cx("border-b border-line bg-paper px-4 sm:px-6 md:px-8 xl:px-12", className)}>
      <div className="page-col flex min-h-16 items-center gap-2 sm:gap-3">
        <Wordmark href="/" className="flex-none" />
        <nav aria-label="Main" className="ml-6 hidden lg:block">
          <ul className="flex items-center gap-1">
            {PUBLIC_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={on(item.href) ? "page" : undefined}
                  className="nav-item inline-flex min-h-11 items-center whitespace-nowrap rounded-sm px-3 text-[0.9375rem] font-medium before:inset-x-3 before:bottom-0 before:h-[3px]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex flex-none items-center gap-2">
          <Link href="/login" className="btn btn-secondary hidden sm:inline-flex">
            Sign in
          </Link>
          <Link href="/signup" className="btn btn-primary">
            Sign up
          </Link>
          <button
            type="button"
            className="btn btn-quiet -mr-2 px-2.5 lg:hidden"
            aria-haspopup="dialog"
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="menu" size={22} />
            <span className="sr-only sm:not-sr-only">Menu</span>
          </button>
        </div>
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu">
        <nav aria-label="Menu">
          <ul className="-mx-2 flex flex-col">
            {PUBLIC_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={on(item.href) ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className="nav-item flex min-h-12 items-center gap-3 rounded-md px-3 text-base before:left-0 before:top-1/4 before:bottom-1/4 before:w-[3px]"
                >
                  <Icon name={item.icon} size={22} />
                  <span className="flex-1">{item.label}</span>
                  <Icon name="chevron-right" size={18} className="text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* Sign in sits in the bar from 640px; on phones it lives here. */}
        <div className="mt-4 border-t border-line pt-4 sm:hidden">
          <Link href="/login" onClick={() => setMenuOpen(false)} className="btn btn-secondary btn-block">
            Sign in
          </Link>
        </div>
      </Sheet>
    </header>
  );
}
