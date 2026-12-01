"use client";

import type { ReactNode } from "react";
import { currentUser, nowOf, useDb, type DbState, type User } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Loading, Skeleton } from "@/components/ui/surface";
import { SignInGate } from "@/components/account/session";

export interface AdminCtx {
  db: DbState;
  user: User;
  now: Date;
}

/**
 * Every admin screen: waits for the browser store, then checks that the
 * signed-in demo user is an administrator. Otherwise it says how to switch.
 */
export function AdminScreen({ title, children }: { title: string; children: (ctx: AdminCtx) => ReactNode }) {
  const db = useDb();
  if (!db)
    return (
      <Loading label={`Loading ${title.toLowerCase()}`}>
        <Skeleton className="h-9 w-48" />
        <Skeleton className="mt-3 h-4 w-72 max-w-full" />
        <div className="mt-6 space-y-3">
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-36 rounded-lg" />
        </div>
      </Loading>
    );
  const user = currentUser(db);
  if (!user)
    return (
      <SignInGate title="Sign in to the admin side" icon="shield">
        Verification, listing review and reports are for the Lakbay administrator.
      </SignInGate>
    );
  if (user.role !== "admin")
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        <EmptyState
          as="h2"
          icon="shield"
          title="This is the admin side"
          action={
            <ButtonLink href={user.role === "organizer" ? "/organizer" : "/trips"} variant="secondary">
              {user.role === "organizer" ? "Go to the organizer side" : "Go to the traveler side"}
            </ButtonLink>
          }
        >
          <p>
            You are signed in as {user.name}, {user.role === "organizer" ? "an organizer" : "a traveler"}. To verify organizers, review
            listings and resolve reports, open <strong>Demo controls</strong> in the dark strip at the top and switch to the admin.
          </p>
        </EmptyState>
      </>
    );
  return <>{children({ db, user, now: nowOf(db) })}</>;
}
