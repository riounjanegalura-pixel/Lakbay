"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { PHONE_ERROR, RuleError, currentUser, gcashNumber, nowOf, repo, savedTripIds, useDb, type DbState, type User } from "@/lib/db/repo";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, Input } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Card, Loading, Notice, Skeleton } from "@/components/ui/surface";
import { ROLE_LABEL } from "@/components/shell/nav";
import { Sheet } from "@/components/ui/sheet";
import { isSampleEmail, SAMPLE_PASSWORD_MESSAGE } from "@/lib/db/actions";
import { hashPassword, newSalt, passwordError } from "@/lib/password";
import { PasswordField } from "./password-field";
import { SignInGate, initials } from "./session";

export function Profile() {
  const db = useDb();
  if (!db)
    return (
      <Loading label="Loading profile">
        <Skeleton className="h-16 w-72 max-w-full" />
        <Skeleton className="mt-6 h-72 rounded-lg" />
      </Loading>
    );
  const user = currentUser(db);
  if (!user)
    return (
      <SignInGate title="Sign in to see your profile" icon="user">
        Your name, phone and sign-in email live here once you have an account.
      </SignInGate>
    );
  return <ProfileBody key={user.id} db={db} user={user} />;
}

type LinkRow = { href: string; label: string; hint: string; icon: IconName };

function linksFor(db: DbState, user: User): LinkRow[] {
  if (user.role === "organizer")
    return [
      { href: "/organizer", label: "Organizer overview", hint: "Requests, receipts and departures", icon: "grid" },
      { href: "/organizer/settings", label: "Business settings", hint: "Brand, payment details and verification documents", icon: "settings" },
      { href: `/organizers/${user.id}`, label: "Your public page", hint: "What joiners see about you", icon: "shield" },
      { href: "/notifications", label: "Notifications", hint: "Everything that changed, newest first", icon: "bell" },
      { href: "/help", label: "Help", hint: "How booking, payments and refunds work", icon: "info" },
    ];
  if (user.role === "admin")
    return [
      { href: "/admin", label: "Admin overview", hint: "Verification, listings and reports", icon: "grid" },
      { href: "/notifications", label: "Notifications", hint: "Everything that changed, newest first", icon: "bell" },
      { href: "/help", label: "Help", hint: "How booking, payments and refunds work", icon: "info" },
    ];
  // Travelers: only what the tab bar does not already show.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(nowOf(db));
  const funds = (db.travelFunds ?? []).filter((f) => f.travelerId === user.id && f.amount > 0 && today <= f.expiresOn).length;
  const saved = savedTripIds(db, user.id).length;
  return [
    { href: "/wallet", label: "Travel fund", hint: funds > 0 ? `${funds} ${funds === 1 ? "fund" : "funds"} ready to use` : "Money kept for a future trip", icon: "refund" },
    { href: "/saved", label: "Saved trips", hint: saved > 0 ? `${saved} saved` : "Trips you keep for later", icon: "heart" },
    { href: "/help", label: "Help", hint: "How booking, payments and refunds work", icon: "info" },
  ];
}

function ProfileBody({ db, user }: { db: DbState; user: User }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const nameErr = (touched || tried) && name.trim().length < 2 ? "Enter your full name." : undefined;
  const dirty = name.trim() !== user.name || phone.trim() !== user.phone;
  const phoneBad = phone.trim() !== "" && phone.trim() !== user.phone && !gcashNumber(phone);
  const phoneRef = useRef<HTMLInputElement>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwDone, setPwDone] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (name.trim().length < 2) return nameRef.current?.focus();
    if (phoneBad) return phoneRef.current?.focus();
    try {
      repo.updateProfile({ userId: user.id, name, phone });
      setError(null);
      setSaved((n) => n + 1);
    } catch (err) {
      setError(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    }
  };

  return (
    <>
      <header className="mb-6 flex items-center gap-4">
        <span aria-hidden="true" className="grid size-14 flex-none place-items-center rounded-full bg-harbor font-display text-xl font-bold text-card">
          {initials(user.name)}
        </span>
        <div className="min-w-0">
          <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">{user.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <Chip tone="info" icon={user.role === "organizer" ? "package" : user.role === "admin" ? "shield" : "compass"}>
              {ROLE_LABEL[user.role]}
            </Chip>
          </p>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <Card>
          <h2 className="text-xl font-bold">Your details</h2>
          <form noValidate onSubmit={submit} className="mt-4 space-y-5">
            <Field label="Full name" error={nameErr} id="pf-name">
              {(ids) => (
                <Input
                  {...ids}
                  ref={nameRef}
                  name="name"
                  autoComplete="name"
                  autoCapitalize="words"
                  maxLength={80}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => setTouched(true)}
                />
              )}
            </Field>
            <Field
              label="Mobile number"
              id="pf-phone"
              hint={user.role === "traveler" ? "Organizers use it to reach you, and it fills in your GCash number for refunds." : "Used to reach you about a trip."}
              error={tried && phoneBad ? PHONE_ERROR : undefined}
            >
              {(ids) => (
                <Input
                  {...ids}
                  ref={phoneRef}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="done"
                  className="font-mono tabular"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              )}
            </Field>
            <dl>
              <dt className="field-label">Sign-in email</dt>
              <dd className="rounded-md border border-line bg-paper px-3.5 py-3 font-mono text-[0.9375rem] tabular [overflow-wrap:anywhere]">
                {user.email}
              </dd>
              <dd className="mt-1.5 text-sm text-ink-3">It can&apos;t be changed here. You sign in with this email and your password.</dd>
            </dl>
            {error ? (
              <div role="alert">
                <Notice tone="danger" icon="alert" title="Not saved">
                  {error}
                </Notice>
              </div>
            ) : null}
            <div role="status">
              {saved > 0 && !dirty ? <Notice key={saved} tone="ok" icon="check" title="Saved" /> : null}
            </div>
            <Button type="submit" variant="primary" className="max-sm:w-full" disabled={!dirty}>
              Save changes
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          <section aria-labelledby="pf-security">
            <h2 id="pf-security" className="text-xl font-bold">
              Security
            </h2>
            {isSampleEmail(user.email) ? (
              <p className="mt-3 text-sm text-ink-3">{SAMPLE_PASSWORD_MESSAGE}</p>
            ) : (
            <button
              type="button"
              onClick={() => {
                setPwDone(false);
                setPwOpen(true);
              }}
              className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 text-left hover:bg-paper"
            >
              <Icon name="shield" size={20} className="text-harbor" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Change password</span>
                <span className="block text-sm text-ink-3">Use your current password to set a new one</span>
              </span>
              <Icon name="chevron-right" size={18} className="text-ink-3" />
            </button>
            )}
            <div role="status">{pwDone ? <Notice tone="ok" icon="check" title="Password changed" /> : null}</div>
            <ChangePassword
              open={pwOpen}
              user={user}
              onClose={() => setPwOpen(false)}
              onDone={() => {
                setPwOpen(false);
                setPwDone(true);
              }}
            />
          </section>
          <nav aria-labelledby="pf-links">
            <h2 id="pf-links" className="text-xl font-bold">
              Go to
            </h2>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">
              {linksFor(db, user).map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex min-h-14 items-center gap-3 px-4 py-3 no-underline hover:bg-paper">
                    <Icon name={l.icon} size={20} className="text-harbor" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{l.label}</span>
                      <span className="block text-sm text-ink-3">{l.hint}</span>
                    </span>
                    <Icon name="chevron-right" size={18} className="text-ink-3" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <section aria-labelledby="pf-out">
            <h2 id="pf-out" className="sr-only">
              Sign out
            </h2>
            <Button
              variant="secondary"
              block
              onClick={() => {
                repo.signOut();
                router.push("/trips");
              }}
            >
              <Icon name="door" size={18} />
              Sign out
            </Button>
            <p className="mt-2 text-sm text-ink-3">Your bookings stay saved in this browser. Sign in with your email to see them again.</p>
          </section>
        </div>
      </div>
    </>
  );
}

function ChangePassword({ open, user, onClose, onDone }: { open: boolean; user: User; onClose: () => void; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [curErr, setCurErr] = useState<string | null>(null);
  const [newErr, setNewErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setCurrent("");
    setNext("");
    setCurErr(null);
    setNewErr(null);
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setCurErr(null);
    setNewErr(null);
    setBusy(true);
    try {
      // A user with no password yet (a real address from an older version) has nothing to check.
      if (user.passwordHash && (await hashPassword(current, user.salt ?? "")) !== user.passwordHash) {
        setCurErr("Your current password is wrong.");
        return;
      }
      const bad = passwordError(next);
      if (bad) {
        setNewErr(bad);
        return;
      }
      const salt = newSalt();
      repo.setPassword({ email: user.email, salt, passwordHash: await hashPassword(next, salt) });
      setCurrent("");
      setNext("");
      onDone();
    } catch (err) {
      setNewErr(err instanceof RuleError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={close} title="Change password" dismiss="closerequest">
      <form noValidate onSubmit={submit} className="space-y-4">
        <input type="email" name="email" autoComplete="username" value={user.email} readOnly hidden />
        <PasswordField label="Current password" id="cp-current" name="current-password" value={current} onChange={setCurrent} error={curErr ?? undefined} autoComplete="current-password" />
        <PasswordField label="New password" id="cp-new" name="new-password" value={next} onChange={setNext} error={newErr ?? undefined} showMeter hint="This is a demo. Don't reuse a password you use anywhere else." autoComplete="new-password" enterKeyHint="done" />
        <Button type="submit" variant="primary" block loading={busy}>
          Save password
        </Button>
      </form>
    </Sheet>
  );
}
