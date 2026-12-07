"use client";

import { currentUser, useDb } from "@/lib/db/repo";
import { ButtonLink } from "@/components/ui/button";

/** The way out of a dead link: the signed-in person's own home, travelers and visitors to the trips. */
export function NotFoundActions() {
  const db = useDb();
  const role = db ? currentUser(db)?.role : undefined;
  const [href, label] =
    role === "organizer" ? ["/organizer", "Go to my dashboard"] : role === "admin" ? ["/admin", "Go to admin"] : ["/trips", "Browse trips"];
  return (
    <>
      <ButtonLink href={href} variant="primary">
        {label}
      </ButtonLink>
      <ButtonLink href="/help" variant="quiet">
        Help
      </ButtonLink>
    </>
  );
}
