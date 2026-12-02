"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { RuleError, currentUser, repo, useDb, type User } from "@/lib/db/repo";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Field, Input } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icon";
import { Card, Loading, Notice, Skeleton } from "@/components/ui/surface";
import { ROLE_LABEL } from "@/components/shell/nav";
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
  return <ProfileBody key={user.id} user={user} />;
}

type LinkRow = { href: string; label: string; hint: string; icon: IconName };

function linksFor(user: User): LinkRow[] {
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
  return [
    { href: "/bookings", label: "My bookings", hint: "Requests, payments and trips", icon: "ticket" },
    { href: "/messages", label: "Messages", hint: "Conversations with organizers", icon: "chat" },
    { href: "/notifications", label: "Notifications", hint: "Everything that changed, newest first", icon: "bell" },
    { href: "/help", label: "Help", hint: "How booking, payments and refunds work", icon: "info" },
  ];
}

function ProfileBody({ user }: { user: User }) {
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (name.trim().length < 2) return nameRef.current?.focus();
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
            <Field label="Mobile number" id="pf-phone" hint="Organizers use it to reach you about a trip.">
              {(ids) => (
                <Input
                  {...ids}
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
              <dd className="mt-1.5 text-sm text-ink-3">It can&apos;t be changed here. In this demo no password is checked.</dd>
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
          <nav aria-labelledby="pf-links">
            <h2 id="pf-links" className="text-xl font-bold">
              Go to
            </h2>
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-card">
              {linksFor(user).map((l) => (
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
