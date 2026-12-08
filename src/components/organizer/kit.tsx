"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  RuleError,
  repo,
  currentUser,
  nowOf,
  organizerProfile,
  useDb,
  type DbState,
  type Organizer,
  type Package,
  type PackageStatus,
  type User,
  type Verification,
} from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Chip, type Tone } from "@/components/ui/chip";
import { cx } from "@/components/ui/cx";
import { Field, Textarea } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Loading, Notice, Skeleton } from "@/components/ui/surface";
import { SignInGate } from "@/components/account/session";
import { formatDate } from "@/lib/format";

/** Can this departure run? Only for packages with a minimum number of joiners. */
export function ViabilityChip({ status }: { status: { min: number | null; reached: boolean; needed: number } }) {
  if (status.min === null) return null;
  return status.reached ? (
    <Chip tone="ok" icon="check">
      Ready to go
    </Chip>
  ) : (
    <Chip tone="warn" icon="users">
      Below minimum: needs {status.needed} more
    </Chip>
  );
}

/* ── Context and guard ──────────────────────────────────────────────────── */

export interface OrgCtx {
  db: DbState;
  user: User;
  org: Organizer;
  now: Date;
}

/**
 * Every organizer screen: waits for the browser store, then checks that the
 * signed-in demo user is an organizer. Otherwise it says how to switch.
 */
export function OrganizerScreen({ title, children }: { title: string; children: (ctx: OrgCtx) => ReactNode }) {
  const db = useDb();
  if (!db) return <ScreenSkeleton title={title} />;
  const user = currentUser(db);
  const org = user ? organizerProfile(db, user.id) : null;
  if (!user) {
    return (
      <SignInGate title="Sign in to the organizer side" icon="package">
        Requests, receipts and packages are kept with your organizer account.
      </SignInGate>
    );
  }
  if (user.role !== "organizer" || !org) {
    return (
      <>
        <h1 className="sr-only">{title}</h1>
        <EmptyState
          as="h2"
          icon="user"
          title="This is the organizer side"
          action={
            <ButtonLink href={user?.role === "admin" ? "/admin" : "/trips"} variant="secondary">
              {user?.role === "admin" ? "Go to the admin side" : "Go to the traveler side"}
            </ButtonLink>
          }
        >
          <p>
            You are signed in as {user ? `${user.name}, ${user.role === "admin" ? "the admin" : `a ${user.role}`}` : "nobody"}. To see requests, receipts and
            packages, open <strong>Demo controls</strong> in the dark strip at the top and switch to an organizer.
          </p>
        </EmptyState>
      </>
    );
  }
  return <>{children({ db, user, org, now: nowOf(db) })}</>;
}

function ScreenSkeleton({ title }: { title: string }) {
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
}

/* ── Page head ──────────────────────────────────────────────────────────── */

export function PageHead({
  title,
  children,
  action,
  eyebrow,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-[1_1_20rem]">
        {eyebrow ? <div className="mb-1">{eyebrow}</div> : null}
        <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{title}</h1>
        {children ? <div className="mt-1.5 max-w-[62ch] text-ink-2">{children}</div> : null}
      </div>
      {action ? <div className="flex flex-none flex-wrap gap-2 max-sm:w-full max-sm:[&>*]:flex-1">{action}</div> : null}
    </header>
  );
}

/** Where the money is, said once, briefly. */
export function MoneyOutsideNote({ children }: { children?: ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm text-ink-3">
      <Icon name="info" size={16} className="mt-0.5" />
      <span>{children ?? "Travelers pay Lakbay, which holds the money and releases it to you less 10%. This prototype only records it."}</span>
    </p>
  );
}

/* ── Chips ──────────────────────────────────────────────────────────────── */

type Meta = { label: string; tone: Tone; icon: IconName };

export const PACKAGE_STATUS: Record<PackageStatus, Meta> = {
  draft: { label: "Draft", tone: "neutral", icon: "file" },
  pending_review: { label: "In admin review", tone: "info", icon: "clock" },
  published: { label: "Published", tone: "ok", icon: "check" },
  rejected: { label: "Rejected by admin", tone: "danger", icon: "x" },
  cancelled: { label: "Cancelled", tone: "neutral", icon: "ban" },
};

export function PackageChips({ pkg, hideStatus }: { pkg: Pick<Package, "status" | "pendingEdit">; hideStatus?: boolean }) {
  const m = PACKAGE_STATUS[pkg.status];
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {hideStatus ? null : (
        <Chip tone={m.tone} icon={m.icon}>
          {m.label}
        </Chip>
      )}
      {pkg.pendingEdit ? (
        <Chip tone="warn" icon="clock">
          Edit waiting for admin
        </Chip>
      ) : null}
    </span>
  );
}

export const VERIFICATION: Record<Verification, Meta & { detail: string }> = {
  unverified: { label: "Not verified", tone: "warn", icon: "shield", detail: "Upload a government ID and business permit. You can draft packages, but not publish them, until you are verified." },
  pending: { label: "Documents in review", tone: "info", icon: "clock", detail: "An admin is checking your documents. You can keep drafting; publishing opens once you are verified." },
  verified: { label: "Verified", tone: "ok", icon: "shield", detail: "Your documents were checked. You can submit packages for review." },
  rejected: { label: "Documents rejected", tone: "danger", icon: "alert", detail: "An admin could not verify your documents. Upload new ones to try again." },
};

export function VerificationChip({ status }: { status: Verification }) {
  const m = VERIFICATION[status];
  return (
    <Chip tone={m.tone} icon={m.icon}>
      {m.label}
    </Chip>
  );
}

/* ── Joiners on a booking ───────────────────────────────────────────────── */

/** A traveler's birth date as the organizer reads it ("born 4 Mar 1995"); older bookings have none. */
export function BornOn({ date }: { date?: string }) {
  if (!date) return null;
  return (
    <span className="whitespace-nowrap text-sm text-ink-3">
      born <span className="tabular">{formatDate(date)}</span>
    </span>
  );
}

/** The organizer moved the dates and this joiner hasn't answered yet. */
export function DateAnswerChip() {
  return (
    <Chip tone="warn" icon="calendar">
      Waiting for a date answer
    </Chip>
  );
}

/* ── Slots meter ────────────────────────────────────────────────────────── */

/**
 * Seats taken out of total. A measurement, not progress: the words carry it,
 * the bar is a quick shape. Few left (2 or fewer) reads in words, not red.
 */
export function SlotsMeter({ taken, total, className }: { taken: number; total: number; className?: string }) {
  const left = Math.max(0, total - taken);
  const pct = total > 0 ? Math.min(100, Math.round((taken / total) * 100)) : 0;
  return (
    <div className={className}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-ink-2">
          <span className="font-mono font-semibold tabular text-ink">{taken}</span> of{" "}
          <span className="font-mono tabular">{total}</span> slots taken
        </span>
        <span className={cx("font-semibold", left === 0 ? "text-ink" : left <= 2 ? "text-warn" : "text-ink-2")}>
          {left === 0 ? "Full" : `${left} left`}
        </span>
      </p>
      <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line">
        <span className={cx("block h-full rounded-full", left === 0 ? "bg-ink-2" : "bg-harbor")} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

/* ── Facts ──────────────────────────────────────────────────────────────── */

export function Facts({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-2 gap-x-4 gap-y-2.5 text-[0.9375rem] sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-sm text-ink-3">{k}</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ── After an action: one message, then focus lands somewhere sensible ─── */

/**
 * The result of the last action. When the acted-on card leaves the list,
 * focus moves here so keyboard users keep their place and hear the result;
 * otherwise it is announced politely without moving focus.
 */
export function useFlash() {
  const [msg, setMsg] = useState<{ text: ReactNode; tone: "ok" | "info"; n: number; focus: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (msg?.focus) ref.current?.focus();
  }, [msg]);
  const show = (text: ReactNode, opts: { focus?: boolean; tone?: "ok" | "info" } = {}) =>
    setMsg((m) => ({ text, tone: opts.tone ?? "ok", n: (m?.n ?? 0) + 1, focus: opts.focus ?? true }));
  const node = (
    <>
      <div ref={ref} tabIndex={-1} className="scroll-mt-4 focus:outline-none">
        {msg ? <Notice key={msg.n} tone={msg.tone} icon="check" title={msg.text} className="mb-5" /> : null}
      </div>
      {/* Always in the DOM, so the polite announcement is heard when focus stays put. */}
      <p role="status" className="sr-only">
        {msg && !msg.focus ? msg.text : null}
      </p>
    </>
  );
  return { node, show, clear: () => setMsg(null) };
}

/** Today's Manila calendar date, YYYY-MM-DD. */
export function manilaToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);
}

export function errorText(e: unknown): string {
  return e instanceof RuleError ? e.message : "Something went wrong. Try again.";
}

/* ── Reason dialog (decline, reject, cancel) ────────────────────────────── */

/**
 * A native modal sheet for every "no" that needs a reason. The reason is
 * required: validated on blur once edited and on submit, focus returns to the
 * field when it is missing. A stray tap on the backdrop never loses typing.
 */
export function ReasonDialog({
  open,
  onClose,
  title,
  description,
  label,
  hint,
  confirmLabel,
  confirmIcon = "x",
  confirmVariant = "danger",
  missingMessage,
  onConfirm,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  label: string;
  hint: string;
  confirmLabel: string;
  confirmIcon?: IconName;
  /** "danger" for every "no" (the default). "primary" when the note closes something out (resolving a report). */
  confirmVariant?: "danger" | "primary";
  missingMessage: string;
  /** Throw a RuleError to show its message. Return normally to close. */
  onConfirm: (reason: string) => void;
  /** What will happen, shown above the field. */
  children?: ReactNode;
}) {
  // A fresh, empty form each time it opens (state adjusted during render, no effect).
  const [round, setRound] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setRound(round + 1);
  }
  return (
    <Sheet open={open} onClose={onClose} title={title} description={description} dismiss="closerequest">
      <ReasonForm
        key={round}
        open={open}
        label={label}
        hint={hint}
        confirmLabel={confirmLabel}
        confirmIcon={confirmIcon}
        confirmVariant={confirmVariant}
        missingMessage={missingMessage}
        onConfirm={onConfirm}
        onCancel={onClose}
      >
        {children}
      </ReasonForm>
    </Sheet>
  );
}

function ReasonForm({
  open,
  label,
  hint,
  confirmLabel,
  confirmIcon,
  confirmVariant,
  missingMessage,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  label: string;
  hint: string;
  confirmLabel: string;
  confirmIcon: IconName;
  confirmVariant: "danger" | "primary";
  missingMessage: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const formId = useId();
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const empty = reason.trim().length === 0;
  const showMissing = (touched || tried) && empty;

  useEffect(() => {
    if (!open) return;
    const t = requestAnimationFrame(() => ref.current?.focus());
    return () => cancelAnimationFrame(t);
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (empty) {
      ref.current?.focus();
      return;
    }
    try {
      onConfirm(reason.trim());
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form id={formId} noValidate onSubmit={submit} className="space-y-4">
      {children ? <div className="space-y-2 text-ink-2">{children}</div> : null}
      <Field label={label} hint={hint} error={showMissing ? missingMessage : undefined}>
        {(ids) => (
          <Textarea
            {...ids}
            ref={ref}
            required
            rows={3}
            maxLength={500}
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
          <Notice tone="danger" icon="alert" title="Not done">
            {error}
          </Notice>
        </div>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          Go back
        </Button>
        <Button type="submit" variant={confirmVariant}>
          <Icon name={confirmIcon} size={18} />
          {confirmLabel}
        </Button>
      </div>
    </form>
  );
}

/** Start a new package draft and open the editor. */
export function useCreatePackage(organizerId: string) {
  const router = useRouter();
  return () => {
    const id = repo.createPackageDraft({ organizerId });
    router.push(`/organizer/packages/${id}?new=1`);
  };
}

/* ── Disabled with a reason ─────────────────────────────────────────────── */

/**
 * A button that cannot act yet but stays focusable, with the reason as its
 * description, so keyboard and screen reader users learn why.
 */
export function BlockedButton({
  children,
  reason,
  variant = "primary",
  size,
  className,
}: {
  children: ReactNode;
  reason: ReactNode;
  variant?: "primary" | "secondary" | "danger";
  size?: "sm" | "md";
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx("max-w-full", className)}>
      <Button variant={variant} size={size} aria-disabled="true" aria-describedby={id} onClick={(e) => e.preventDefault()} className="max-sm:w-full">
        {children}
      </Button>
      <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-2">
        <Icon name="info" size={16} className="mt-0.5 flex-none text-ink-3" />
        <span>{reason}</span>
      </p>
    </div>
  );
}
