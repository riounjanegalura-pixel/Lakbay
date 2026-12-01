"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/shell/wordmark";
import { ILLUSTRATIVE_NOTE } from "@/components/shell/nav";

/**
 * Sign in, sign up, forgot: a calm single column with no app navigation, so
 * the one form is the whole screen. The way back to browsing stays visible.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-2.5rem)] flex-col px-4 pb-[calc(1.5rem+var(--safe-bottom))] pt-5 sm:px-6 sm:pt-10">
      <header className="mx-auto flex w-full max-w-[27rem] items-center justify-between gap-3">
        <Wordmark />
        <Link href="/trips" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-harbor no-underline hover:underline">
          Browse trips
        </Link>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto mt-6 w-full max-w-[27rem] flex-1 focus:outline-none sm:mt-10">
        {children}
      </main>
      <footer className="mx-auto mt-10 w-full max-w-[27rem] text-sm text-ink-3">
        <p>{ILLUSTRATIVE_NOTE}</p>
        <p className="mt-1">
          <Link href="/help" className="font-semibold text-harbor">
            Help
          </Link>
        </p>
      </footer>
    </div>
  );
}
