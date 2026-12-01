"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, repo, useDb } from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/surface";
import { loginHref } from "@/components/account/session";

const MIN = 10;

type Target = { packageId: string; bookingId?: never } | { bookingId: string; packageId?: never };

/**
 * "Report this listing" / "Report a problem with this booking". Deliberately
 * quiet: a secondary trigger and a secondary submit, never orange, so it never
 * competes with the screen's one positive next step.
 */
export function ReportAction({ target, variant }: { target: Target; variant: "link" | "row" }) {
  const db = useDb();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const user = db ? currentUser(db) : null;
  const isListing = "packageId" in target && Boolean(target.packageId);
  const label = isListing ? "Report this listing" : "Report a problem with this booking";
  const hint = isListing ? "Wrong details, a scam, or anything unsafe" : "A dispute with the organizer, or anything that went wrong";

  const trigger =
    variant === "row" ? (
      <button
        type="button"
        aria-haspopup={user ? "dialog" : undefined}
        onClick={() => {
          setRound((r) => r + 1);
          setOpen(true);
        }}
        className="flex min-h-14 w-full items-center gap-3 bg-transparent px-4 py-3 text-left hover:bg-paper"
      >
        <Icon name="flag" size={20} className="text-harbor" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{label}</span>
          <span className="block text-sm text-ink-3">{hint}</span>
        </span>
        <Icon name="chevron-right" size={18} className="text-ink-3" />
      </button>
    ) : (
      <Button
        variant="quiet"
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setRound((r) => r + 1);
          setOpen(true);
        }}
        className="-ml-2"
      >
        <Icon name="flag" size={18} />
        {label}
      </Button>
    );

  return (
    <>
      {trigger}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        description="An admin reads every report."
        dismiss="closerequest"
      >
        {!db ? null : !user ? (
          <div className="space-y-3">
            <p className="text-ink-2">Sign in so an admin can reply to you about the report.</p>
            <ButtonLink href={loginHref(pathname)} variant="secondary" onClick={() => setOpen(false)}>
              Sign in
            </ButtonLink>
          </div>
        ) : (
          <ReportForm key={round} open={open} reporterId={user.id} target={target} isListing={isListing} onClose={() => setOpen(false)} />
        )}
      </Sheet>
    </>
  );
}

function ReportForm({
  open,
  reporterId,
  target,
  isListing,
  onClose,
}: {
  open: boolean;
  reporterId: string;
  target: Target;
  isListing: boolean;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const short = reason.trim().length < MIN;
  const fieldError = (touched || tried) && short ? `Describe what happened in at least a sentence (${MIN} characters or more).` : undefined;

  useEffect(() => {
    if (!open) return;
    const t = requestAnimationFrame(() => (sent ? doneRef.current : ref.current)?.focus());
    return () => cancelAnimationFrame(t);
  }, [open, sent]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (short) return ref.current?.focus();
    try {
      repo.createReport({ reporterId, reason: reason.trim(), ...target });
      setSent(true);
    } catch (err) {
      setError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  if (sent)
    return (
      <div ref={doneRef} tabIndex={-1} className="space-y-4 focus:outline-none">
        <Notice tone="ok" icon="check" title="Report sent">
          An admin will review it and you&apos;ll be notified of the outcome in{" "}
          <Link href="/notifications" className="font-semibold text-harbor" onClick={onClose}>
            Notifications
          </Link>
          .
        </Notice>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <p className="text-ink-2">
        {isListing
          ? "Tell us what is wrong with this trip listing. The organizer does not see who reported it."
          : "Tell us what went wrong with this booking. An admin can look at the payments and messages on it."}
      </p>
      <Field
        label="What happened?"
        hint={`At least ${MIN} characters. ${reason.trim().length} / 1000`}
        error={fieldError}
      >
        {(ids) => (
          <Textarea
            {...ids}
            ref={ref}
            required
            rows={4}
            minLength={MIN}
            maxLength={1000}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            onBlur={() => {
              if (reason.length > 0) setTouched(true);
            }}
          />
        )}
      </Field>
      {error ? (
        <div role="alert">
          <Notice tone="danger" icon="alert" title="Not sent">
            {error}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="quiet" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="secondary">
          <Icon name="flag" size={18} />
          Send report
        </Button>
      </div>
    </form>
  );
}
