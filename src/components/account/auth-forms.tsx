"use client";

/**
 * Sign in, sign up and forgot password. FRONT-END DEMO: no password is
 * checked and no email is sent; the screens say so. Real auth is Phase 7.
 * Autofill per the Chrome sign-in / sign-up guides: one form each, stable
 * ids and names, type=email + autocomplete=username, spellcheck off on
 * identifiers, a single full-name field, enterkeyhint on the last field.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { RuleError, currentUser, repo, useDb, type User } from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Chip } from "@/components/ui/chip";
import { Loading, Notice, Skeleton } from "@/components/ui/surface";
import { ROLE_LABEL } from "@/components/shell/nav";
import { HOME_FOR, safeNext, signupHref, loginHref } from "./session";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEMO_IDS = ["u_ana", "u_ben", "u_cara", "u_org1", "u_org2", "u_org3", "u_admin"];

function emailError(v: string): string | null {
  if (!v.trim()) return "Enter your email address.";
  if (!EMAIL.test(v.trim())) return "Enter an email address like name@example.com.";
  return null;
}

/** The auth card: a ticket stub carrying the page title, then the form. */
export function AuthCard({ title, lead, children }: { title: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="ticket">
      <div className="ticket-stub px-5 pb-5 pt-5 sm:px-6">
        <h1 className="font-display text-3xl font-extrabold leading-none tracking-[-0.03em]">{title}</h1>
        {lead ? <p className="mt-2 text-[0.9375rem] text-harbor-ink">{lead}</p> : null}
      </div>
      <div className="perforation" aria-hidden="true" />
      <div className="px-5 pb-6 pt-5 sm:px-6">{children}</div>
    </div>
  );
}

function AuthSkeleton() {
  return (
    <Loading label="Loading">
      <div className="ticket">
        <div className="ticket-stub px-5 pb-5 pt-5">
          <Skeleton className="h-8 w-40 bg-card/60" />
        </div>
        <div className="perforation" />
        <div className="space-y-3 p-5">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      </div>
    </Loading>
  );
}

/** Already signed in: say who, offer to continue, or to sign out and switch. */
function SignedIn({ user, next }: { user: User; next: string | null }) {
  return (
    <AuthCard title="You're signed in" lead={<>as {user.name}</>}>
      <p className="flex flex-wrap items-center gap-2 text-ink-2">
        <span className="font-mono text-sm tabular [overflow-wrap:anywhere]">{user.email}</span>
        <Chip tone="info" icon="user">
          {ROLE_LABEL[user.role]}
        </Chip>
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <ButtonLink href={next ?? HOME_FOR[user.role]} variant="primary" block>
          Continue
          <Icon name="arrow-right" size={18} />
        </ButtonLink>
        <Button variant="secondary" block onClick={() => repo.signOut()}>
          Sign out and use another account
        </Button>
      </div>
    </AuthCard>
  );
}

/* ── Sign in ───────────────────────────────────────────────────────────── */

export function LoginForm() {
  const db = useDb();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [going, setGoing] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  if (!db) return <AuthSkeleton />;
  const user = currentUser(db);
  if (going)
    return (
      <p role="status" className="text-ink-2">
        Signing in…
      </p>
    );
  if (user) return <SignedIn user={user} next={next} />;

  const fieldError = (touched || tried) && emailError(email);
  const shown = ruleError ?? (fieldError || null);

  const go = (address: string) => {
    try {
      const id = repo.signIn({ email: address });
      setGoing(true);
      const role = db.users.find((u) => u.id === id)?.role ?? "traveler";
      router.replace(next ?? HOME_FOR[role]);
    } catch (err) {
      setRuleError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
      ref.current?.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    if (emailError(email)) return ref.current?.focus();
    go(email);
  };

  const demo = DEMO_IDS.map((id) => db.users.find((u) => u.id === id)).filter((u): u is User => Boolean(u));

  return (
    <div className="space-y-6">
      <AuthCard title="Sign in" lead="See your bookings, payments and messages.">
        <Notice tone="info" icon="info" title="Demo: no password is checked">
          Accounts here are a front-end demo. Enter the email of an account to use it.
        </Notice>
        <form id="sign-in" name="sign-in" noValidate onSubmit={submit} className="mt-5 space-y-4">
          <Field label="Email" error={shown || undefined} id="email">
            {(ids) => (
              <Input
                {...ids}
                ref={ref}
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                autoCorrect="off"
                enterKeyHint="go"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setRuleError(null);
                }}
                onBlur={() => {
                  if (email.length > 0) setTouched(true);
                }}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" block>
            Sign in
          </Button>
        </form>
        <p className="mt-5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[0.9375rem]">
          <Link href={signupHref(next)} className="inline-flex min-h-11 items-center font-semibold text-harbor">
            Create an account
          </Link>
          <Link href="/forgot" className="inline-flex min-h-11 items-center font-semibold text-harbor">
            Can&apos;t sign in?
          </Link>
        </p>
      </AuthCard>

      <section aria-labelledby="demo-accounts" className="rounded-lg border border-dashed border-line-2 px-4 py-4 sm:px-5">
        <h2 id="demo-accounts" className="flex items-center gap-2 text-base font-semibold">
          <span className="rounded-sm border border-ink/30 px-1.5 font-mono text-xs font-semibold tracking-wider">DEMO</span>
          Sample accounts
        </h2>
        <p className="mt-1 text-sm text-ink-3">For trying each side. Signs in straight away.</p>
        <ul className="mt-3 grid gap-1.5">
          {demo.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => go(u.email)}
                className="flex min-h-12 w-full items-center justify-between gap-3 rounded-md border border-line-2 bg-card px-3 py-2 text-left transition-colors hover:border-harbor hover:bg-harbor-wash/40"
              >
                <span className="min-w-0">
                  <span className="block font-semibold">{u.name}</span>
                  <span className="block font-mono text-xs text-ink-3">{u.email}</span>
                </span>
                <span className="flex-none text-sm text-ink-2">{ROLE_LABEL[u.role]}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ── Sign up ───────────────────────────────────────────────────────────── */

type Kind = "traveler" | "organizer";
type Key = "name" | "email" | "phone" | "brand";

function check(k: Key, v: string): string | null {
  const t = v.trim();
  if (k === "name") return t.length >= 2 ? null : "Enter your full name.";
  if (k === "email") return emailError(v);
  if (k === "phone") return t.replace(/\D/g, "").length >= 7 ? null : "Enter a phone number like 0917 123 4567.";
  return t.length >= 2 ? null : "Enter your business or brand name.";
}

export function SignupForm() {
  const db = useDb();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const [role, setRole] = useState<Kind>(params.get("role") === "organizer" ? "organizer" : "traveler");
  const [vals, setVals] = useState<Record<Key, string>>({ name: "", email: "", phone: "", brand: "" });
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<{ key: Key | null; text: string } | null>(null);
  const [going, setGoing] = useState(false);
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});

  if (!db) return <AuthSkeleton />;
  const user = currentUser(db);
  if (going)
    return (
      <p role="status" className="text-ink-2">
        Creating your account…
      </p>
    );
  if (user) return <SignedIn user={user} next={next} />;

  const keys: Key[] = role === "organizer" ? ["name", "email", "phone", "brand"] : ["name", "email", "phone"];
  const err = (k: Key) => {
    if (ruleError?.key === k) return ruleError.text;
    return (touched[k] || tried) && check(k, vals[k]) ? check(k, vals[k]) : null;
  };
  const set = (k: Key, v: string) => {
    setVals((s) => ({ ...s, [k]: v }));
    if (ruleError) setRuleError(null);
  };
  const blur = (k: Key) => {
    if (vals[k].length > 0) setTouched((t) => ({ ...t, [k]: true }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    const bad = keys.find((k) => check(k, vals[k]));
    if (bad) return refs.current[bad]?.focus();
    try {
      repo.signUp({ name: vals.name, email: vals.email, phone: vals.phone, role, brand: role === "organizer" ? vals.brand : undefined });
      setGoing(true);
      router.replace(role === "organizer" ? "/organizer/settings" : (next ?? "/trips"));
    } catch (e2) {
      const text = e2 instanceof RuleError ? e2.message : "Something went wrong. Try again.";
      const key: Key | null = /email/i.test(text) ? "email" : /brand/i.test(text) ? "brand" : /name/i.test(text) ? "name" : null;
      setRuleError({ key, text });
      if (key) refs.current[key]?.focus();
    }
  };

  const input = (k: Key, extra: Parameters<typeof Input>[0]) =>
    function renderInput(ids: object) {
      return (
        <Input
          {...ids}
          ref={(el) => {
            refs.current[k] = el;
          }}
          id={`su-${k}`}
          name={k}
          required
          value={vals[k]}
          onChange={(e) => set(k, e.target.value)}
          onBlur={() => blur(k)}
          enterKeyHint={k === keys[keys.length - 1] ? "done" : "next"}
          {...extra}
        />
      );
    };

  return (
    <AuthCard title="Create an account" lead="Free. It takes a minute.">
      <Notice tone="info" icon="info" title="Demo: no password, no email sent">
        Accounts here are a front-end demo kept in this browser. You sign in with your email.
      </Notice>
      <form id="sign-up" name="sign-up" noValidate onSubmit={submit} className="mt-5 space-y-5">
        <fieldset>
          <legend className="field-label">I want to</legend>
          <div className="grid gap-2">
            <RoleOption checked={role === "traveler"} onChange={() => setRole("traveler")} title="Join group trips" body="Find, compare and request seats as a traveler." icon="compass" />
            <RoleOption checked={role === "organizer"} onChange={() => setRole("organizer")} title="Run group trips" body="Publish packages and take requests as an organizer." icon="package" />
          </div>
        </fieldset>
        <Field label="Full name" error={err("name") ?? undefined} id="su-name">
          {input("name", { autoComplete: "name", autoCapitalize: "words", maxLength: 80 })}
        </Field>
        <Field label="Email" error={err("email") ?? undefined} id="su-email" hint="You sign in with this.">
          {input("email", { type: "email", autoComplete: "username", spellCheck: false, autoCapitalize: "none", autoCorrect: "off" })}
        </Field>
        <Field label="Mobile number" error={err("phone") ?? undefined} id="su-phone" hint="For the organizer to reach you about a trip.">
          {input("phone", { type: "tel", inputMode: "tel", autoComplete: "tel", className: "font-mono tabular" })}
        </Field>
        {role === "organizer" ? (
          <Field label="Business or brand name" error={err("brand") ?? undefined} id="su-brand" hint="Shown to joiners on your trips.">
            {input("brand", { autoComplete: "organization", maxLength: 60 })}
          </Field>
        ) : null}
        {ruleError && !ruleError.key ? (
          <div role="alert">
            <Notice tone="danger" icon="alert" title="Not created">
              {ruleError.text}
            </Notice>
          </div>
        ) : null}
        {role === "organizer" ? (
          <p className="text-sm text-ink-2">
            Next you upload a government ID and a business permit. An admin checks them before your trips can go live.
          </p>
        ) : null}
        <Button type="submit" variant="primary" block>
          Create account
        </Button>
      </form>
      <p className="mt-4 text-[0.9375rem] text-ink-2">
        Already have an account?{" "}
        <Link href={loginHref(next)} className="font-semibold text-harbor">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

function RoleOption({
  checked,
  onChange,
  title,
  body,
  icon,
}: {
  checked: boolean;
  onChange: () => void;
  title: string;
  body: string;
  icon: "compass" | "package";
}) {
  return (
    <label
      className={cx(
        "choice flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3.5 transition-colors",
        checked ? "border-harbor bg-harbor-wash/50 shadow-paper" : "border-line-2",
      )}
    >
      <input type="radio" name="role" checked={checked} onChange={onChange} className="mt-1 size-[1.125rem] flex-none" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-2">{body}</span>
      </span>
      <Icon name={icon} size={22} className={checked ? "text-harbor" : "text-ink-3"} />
    </label>
  );
}

/* ── Forgot ────────────────────────────────────────────────────────────── */

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const error = tried ? emailError(email) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (emailError(email)) return ref.current?.focus();
    setDone(true);
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  if (done)
    return (
      <AuthCard title="No email sent" lead="This is a demo, so there is no password to reset.">
        <h2 ref={resultRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
          Demo: no email is sent. Sign in with your email instead.
        </h2>
        <p className="mt-2 text-ink-2">
          There are no passwords in this demo. Enter <span className="font-mono text-sm tabular [overflow-wrap:anywhere]">{email.trim()}</span> on the sign-in page to
          use that account.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <ButtonLink href={`/login?email=${encodeURIComponent(email.trim())}`} variant="primary" block>
            Go to sign in
          </ButtonLink>
          <Button variant="quiet" block onClick={() => setDone(false)}>
            Use a different email
          </Button>
        </div>
      </AuthCard>
    );

  return (
    <AuthCard title="Can't sign in?" lead="Enter the email you signed up with.">
      <form id="forgot" name="forgot" noValidate onSubmit={submit} className="space-y-4">
        <Field label="Email" error={error ?? undefined} id="forgot-email">
          {(ids) => (
            <Input
              {...ids}
              ref={ref}
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint="go"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block>
          Continue
        </Button>
      </form>
      <p className="mt-4 text-[0.9375rem]">
        <Link href="/login" className="inline-flex min-h-11 items-center font-semibold text-harbor">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}
