"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { AuthCard } from "./auth-card";
import { cleanCode, codeError, verifyCode } from "./code";

/**
 * The "Check your email" step shared by Sign in, Sign up and Can't sign in. One code field
 * (autofill and paste work, a screen reader sees one control). The email itself is a later phase
 * (Brevo); until then the dashed DEMO box below stands in for it. Delete that box and swap
 * `verifyCode` for the server check when email is wired in.
 */
export function CodeStep({
  email,
  busy,
  onVerified,
  onBack,
}: {
  email: string;
  busy: boolean;
  onVerified: () => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  const error = tried ? codeError(code) : null;

  useEffect(() => {
    ref.current?.focus();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!verifyCode(email, code)) return ref.current?.focus();
    onVerified();
  };

  return (
    <AuthCard title="Check your email" lead={<>We sent a 6-digit code to <span className="font-mono text-sm tabular [overflow-wrap:anywhere]">{email}</span>.</>}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <Field label="6-digit code" error={error ?? undefined} id="otp">
          {(ids) => (
            <Input
              {...ids}
              ref={ref}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              enterKeyHint="go"
              spellCheck={false}
              maxLength={12}
              required
              value={code}
              onChange={(e) => {
                setCode(cleanCode(e.target.value));
                setSent("");
              }}
              className="text-center font-mono text-2xl tracking-[0.4em] tabular"
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block loading={busy}>
          {busy ? "Signing in…" : "Verify"}
        </Button>
      </form>
      <p role="status" className="mt-3 min-h-5 text-sm text-ink-2">
        {sent}
      </p>
      <div className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[0.9375rem]">
        <button
          type="button"
          onClick={() => setSent(`A new code was sent to ${email}.`)}
          className="inline-flex min-h-11 items-center font-semibold text-harbor"
        >
          Send a new code
        </button>
        <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center font-semibold text-harbor">
          Use a different email
        </button>
      </div>

      {/* DEMO ONLY: stands in for the email. Remove with the Brevo step. */}
      <section aria-labelledby="demo-code" className="mt-5 rounded-lg border border-dashed border-line-2 px-4 py-4">
        <h2 id="demo-code" className="flex items-center gap-2 text-base font-semibold">
          <span className="rounded-sm border border-ink/30 px-1.5 font-mono text-xs font-semibold tracking-wider">DEMO</span>
          No email is sent
        </h2>
        <p className="mt-1 text-sm text-ink-3">Type any 6 digits above, or skip the code.</p>
        <Button variant="secondary" block className="mt-3" disabled={busy} onClick={onVerified}>
          Skip the code
        </Button>
      </section>
    </AuthCard>
  );
}
