"use client";

/**
 * Full screen after this browser is signed out because the account signed in somewhere else.
 * Mounted once from the root layout. Kept in the saved data, so every tab shows it, also after a reload.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { repo, useDb } from "@/lib/db/repo";
import { loginHref } from "@/components/account/session";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/surface";

export function SignedOutScreen() {
  const db = useDb();
  const open = !!db?.signedOutElsewhere;
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);

  if (!open) return null;

  const leave = (to: string) => {
    repo.dismissSignedOut();
    router.push(to);
  };

  return (
    <dialog ref={ref} aria-label="You have been signed out" onClose={() => repo.dismissSignedOut()} className="m-0 h-dvh max-h-none w-screen max-w-none bg-paper p-4 text-ink open:grid open:place-items-center">
      <EmptyState
        as="h2"
        icon="user"
        title="You have been signed out"
        action={
          <>
            <Button type="button" variant="primary" onClick={() => leave(loginHref(window.location.pathname))}>
              Sign in again
            </Button>
            <Button type="button" variant="secondary" onClick={() => leave("/")}>
              Go to home
            </Button>
          </>
        }
      >
        <p>Your account was signed in on another browser, so this one was signed out. If that was not you, sign in again and change your password.</p>
      </EmptyState>
    </dialog>
  );
}
