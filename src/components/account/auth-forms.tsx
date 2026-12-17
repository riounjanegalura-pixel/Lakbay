"use client";

/**
 * Sign in, sign up and can't-sign-in. FRONT-END DEMO: a salted SHA-256 password (password.ts, not
 * production grade). Sign in is email + password. Sign up and Can't sign in add a 6-digit code step
 * (code-step.tsx), emailed through Brevo; Can't sign in then asks for a new password.
 * Autofill per the Chrome sign-in / sign-up guides: one form each, stable
 * ids and names, type=email + autocomplete=username, spellcheck off on
 * identifiers, a single full-name field, enterkeyhint on the last field.
 */
import { isSampleEmail, SAMPLE_PASSWORD_MESSAGE } from "@/lib/db/actions";
import { hashPassword, newSalt, passwordError } from "@/lib/password";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { PHONE_ERROR, RuleError, currentUser, gcashNumber, heardFromShared, repo, useDb, useSynced, type User } from "@/lib/db/repo";
import { Button, ButtonLink } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { Field, Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Chip } from "@/components/ui/chip";
import { Loading, Notice, Skeleton } from "@/components/ui/surface";
import { ROLE_LABEL } from "@/components/shell/nav";
import { AuthCard } from "./auth-card";
import { PasswordField } from "./password-field";
import { CodeStep } from "./code-step";
import { HOME_FOR, safeNext, signupHref, loginHref } from "./session";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_ACCOUNT = "No account uses that email. Check the address or sign up.";
const hasAccount = (users: { email: string }[], email: string) =>
  users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase());

function emailError(v: string): string | null {
  if (!v.trim()) return "Enter your email address.";
  if (!EMAIL.test(v.trim())) return "Enter an email address like name@example.com.";
  return null;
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

/** Used when the email has no account or no salt, so the check (and the message) look the same. */
const DUMMY_SALT = "lakbay-no-such-account";

export function LoginForm() {
  const db = useDb();
  const synced = useSynced();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [going, setGoing] = useState(false);
  const [stay, setStay] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement | null>(null);

  if (!db || !synced) return <AuthSkeleton />;
  const user = currentUser(db);
  if (user && !going) return <SignedIn user={user} next={next} />;

  const fieldError = (touched || tried) && emailError(email);
  const pwError = tried && !password ? "Enter your password." : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    if (emailError(email)) return ref.current?.focus();
    if (!password) return pwRef.current?.focus();
    setGoing(true);
    try {
      const known = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
      const passwordHash = await hashPassword(password, known?.salt ?? DUMMY_SALT);
      const id = repo.signIn({ email, passwordHash, stay });
      const role = db.users.find((u) => u.id === id)?.role ?? "traveler";
      router.replace(next ?? HOME_FOR[role]);
    } catch (err) {
      setGoing(false);
      setRuleError(
        !heardFromShared()
          ? "We can't reach Lakbay right now, so we can't check your sign-in. Check your connection and try again."
          : err instanceof RuleError
            ? err.message
            : "Something went wrong. Try again.",
      );
      requestAnimationFrame(() => pwRef.current?.focus());
    }
  };

  return (
    <div className="space-y-6">
      <AuthCard title="Sign in" lead="See your bookings, payments and messages.">
        <form id="sign-in" name="sign-in" noValidate onSubmit={submit} className="space-y-4">
          <Field label="Email" error={fieldError || undefined} id="email">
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
                enterKeyHint="next"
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
          <PasswordField
            label="Password"
            id="password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setRuleError(null);
            }}
            error={ruleError ?? pwError ?? undefined}
            autoComplete="current-password"
            enterKeyHint="go"
            inputRef={(el) => {
              pwRef.current = el;
            }}
          />
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" name="stay" className="mt-1 size-[1.125rem] flex-none" checked={stay} onChange={(e) => setStay(e.target.checked)} />
            <span>
              <span className="block font-semibold">Keep me signed in on this device</span>
              <span className="block text-sm text-ink-2">Leave it off on a shared computer. Without it you are signed out after 12 hours away.</span>
            </span>
          </label>
          <Button type="submit" variant="primary" block loading={going}>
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
  if (k === "phone") return gcashNumber(t) ? null : PHONE_ERROR;
  return t.length >= 2 ? null : "Enter your business or brand name.";
}

export function SignupForm() {
  const db = useDb();
  const synced = useSynced();
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const [role, setRole] = useState<Kind>(params.get("role") === "organizer" ? "organizer" : "traveler");
  const [vals, setVals] = useState<Record<Key, string>>({ name: "", email: "", phone: "", brand: "" });
  const [touched, setTouched] = useState<Partial<Record<Key, boolean>>>({});
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<{ key: Key | null; text: string } | null>(null);
  const [going, setGoing] = useState(false);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [step, setStep] = useState<"form" | "code">("form");
  const pwRef = useRef<HTMLInputElement | null>(null);
  const refs = useRef<Partial<Record<Key, HTMLInputElement | null>>>({});

  if (!db || !synced) return <AuthSkeleton />;
  const user = currentUser(db);
  if (user && !going) return <SignedIn user={user} next={next} />;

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

  const fail = (text: string) => {
    const key: Key | null = /email/i.test(text) ? "email" : /brand/i.test(text) ? "brand" : /name/i.test(text) ? "name" : null;
    setGoing(false);
    setStep("form");
    setRuleError({ key, text });
    if (key) requestAnimationFrame(() => refs.current[key]?.focus());
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    const bad = keys.find((k) => check(k, vals[k]));
    if (bad) return refs.current[bad]?.focus();
    if (hasAccount(db.users, vals.email)) return fail("An account with that email already exists. Sign in instead.");
    const bad2 = passwordError(password);
    if (bad2) {
      setPwError(bad2);
      return pwRef.current?.focus();
    }
    setStep("code");
  };

  /** After the code step: the account is created only now. */
  const create = async () => {
    try {
      const salt = newSalt();
      const passwordHash = await hashPassword(password, salt);
      repo.signUp({ name: vals.name, email: vals.email, phone: vals.phone, role, brand: role === "organizer" ? vals.brand : undefined, salt, passwordHash });
      setGoing(true);
      router.replace(role === "organizer" ? "/organizer/settings" : (next ?? "/trips"));
    } catch (e2) {
      fail(e2 instanceof RuleError ? e2.message : "Something went wrong. Try again.");
    }
  };

  if (step === "code") return <CodeStep email={vals.email.trim()} busy={going} onVerified={create} onBack={() => setStep("form")} />;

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
      <form id="sign-up" name="sign-up" noValidate onSubmit={submit} className="space-y-5">
        <fieldset>
          <legend className="field-label">I want to</legend>
          <div className="grid gap-2">
            <RoleOption checked={role === "traveler"} onChange={() => setRole("traveler")} title="Join group trips" body="Find, compare and request seats as a traveler." icon="compass" />
            <RoleOption checked={role === "organizer"} onChange={() => setRole("organizer")} title="Run group trips" body="Publish packages and take requests as an organizer." icon="package" />
          </div>
        </fieldset>
        <Field label="Full name" error={err("name") ?? undefined} id="su-name">
          {input("name", { placeholder: "Juan Dela Cruz", autoComplete: "name", autoCapitalize: "words", maxLength: 80 })}
        </Field>
        <Field label="Email" error={err("email") ?? undefined} id="su-email" hint="You sign in with this. We'll email you a code to confirm it.">
          {input("email", { type: "email", autoComplete: "username", spellCheck: false, autoCapitalize: "none", autoCorrect: "off" })}
        </Field>
        <Field label="Mobile number" error={err("phone") ?? undefined} id="su-phone" hint="For the organizer to reach you about a trip.">
          {input("phone", { placeholder: "+63 917 123 4567", type: "tel", inputMode: "tel", autoComplete: "tel", className: "font-mono tabular" })}
        </Field>
        <PasswordField
          label="Password"
          id="su-password"
          value={password}
          onChange={(v) => {
            setPassword(v);
            setPwError(null);
          }}
          error={pwError ?? undefined}
          showMeter
          hint="This is a demo. Don't reuse a password you use anywhere else."
          autoComplete="new-password"
          enterKeyHint="done"
          inputRef={(el) => {
            pwRef.current = el;
          }}
        />
        {role === "organizer" ? (
          <Field label="Business or brand name" error={err("brand") ?? undefined} id="su-brand" hint="Shown to joiners on your trips.">
            {input("brand", { placeholder: "Juan Trails", autoComplete: "organization", maxLength: 60 })}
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
      <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[0.9375rem] text-ink-2">
        Already have an account?
        <Link href={loginHref(next)} className="inline-flex min-h-11 items-center font-semibold text-harbor underline">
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
  const db = useDb();
  const synced = useSynced();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [step, setStep] = useState<"email" | "code" | "password">("email");
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [going, setGoing] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const pwRef = useRef<HTMLInputElement | null>(null);

  if (!db || !synced) return <AuthSkeleton />;
  const error = ruleError ?? (tried ? emailError(email) : null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setRuleError(null);
    if (emailError(email)) return ref.current?.focus();
    if (!hasAccount(db.users, email)) {
      setRuleError(NO_ACCOUNT);
      return ref.current?.focus();
    }
    if (isSampleEmail(email)) {
      setRuleError(SAMPLE_PASSWORD_MESSAGE);
      return ref.current?.focus();
    }
    setStep("code");
  };

  /** The code proves the email; the new password then signs in. */
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const bad = passwordError(password);
    if (bad) {
      setPwError(bad);
      return pwRef.current?.focus();
    }
    setGoing(true);
    try {
      const salt = newSalt();
      const passwordHash = await hashPassword(password, salt);
      repo.setPassword({ email, salt, passwordHash });
      const id = repo.signIn({ email, passwordHash });
      router.replace(HOME_FOR[db.users.find((u) => u.id === id)?.role ?? "traveler"]);
    } catch (err) {
      setGoing(false);
      setPwError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  if (step === "code") return <CodeStep email={email.trim()} busy={false} onVerified={() => setStep("password")} onBack={() => setStep("email")} />;

  if (step === "password")
    return (
      <AuthCard title="Choose a new password" lead="You will use it the next time you sign in.">
        <form id="new-password" name="new-password" noValidate onSubmit={save} className="space-y-4">
          <input type="email" name="email" autoComplete="username" value={email.trim()} readOnly hidden />
          <PasswordField
            label="New password"
            id="np-password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setPwError(null);
            }}
            error={pwError ?? undefined}
            showMeter
            autoComplete="new-password"
            enterKeyHint="done"
            inputRef={(el) => {
              pwRef.current = el;
              if (el && !el.dataset.f) {
                el.dataset.f = "1";
                el.focus();
              }
            }}
          />
          <Button type="submit" variant="primary" block loading={going}>
            Save password
          </Button>
        </form>
      </AuthCard>
    );

  return (
    <AuthCard title="Can't sign in?" lead="Enter the email you signed up with. We'll send you a code, then you choose a new password.">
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
              onChange={(e) => {
                setEmail(e.target.value);
                setRuleError(null);
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block>
          Send code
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
