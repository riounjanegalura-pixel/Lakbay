"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { AuthCard } from "./auth-card";
import { checkCode, cleanCode, codeError, sendCode, type SentCode } from "./code";

/**
 * The "Check your email" step shared by Sign in, Sign up and Can't sign in. One code field
 * (autofill and paste work, a screen reader sees one control). A code is emailed through Brevo.
 * Sample accounts, and a site with no email settings, get the dashed DEMO box instead.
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
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState<SentCode | null>(null);
  const request = useRef<Promise<SentCode> | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const error = problem ?? (tried ? codeError(code) : null);

  const send = () => {
    request.current = sendCode(email).then((result) => {
      setSent(result);
      if ("error" in result) setProblem(result.error);
      return result;
    });
    return request.current;
  };

  useEffect(() => {
    ref.current?.focus();
    if (!request.current) void send();
    // One code per visit to this step; "Send a new code" asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    setProblem(null);
    if (codeError(code)) return ref.current?.focus();
    setChecking(true);
    const result = await (request.current ?? send());
    if ("demo" in result) return onVerified();
    let verdict: string;
    if ("error" in result) verdict = result.error;
    else {
      try {
        const answer = await checkCode(email, code, result.token);
        if (answer === "ok") return onVerified();
        verdict = answer === "wrong" ? "That is not the code we sent. Check the latest email." : "That code has expired. Send a new one.";
      } catch {
        verdict = "We could not check the code. Try again.";
      }
    }
    setChecking(false);
    setProblem(verdict);
    ref.current?.focus();
  };

  const resend = async () => {
    setNote("");
    setProblem(null);
    const before = sent;
    const result = await send();
    if ("token" in result) setNote(`A new code was sent to ${email}.`);
    // A refused resend leaves the earlier code usable.
    else if ("error" in result && before && "token" in before) {
      request.current = Promise.resolve(before);
      setSent(before);
    }
  };

  const demo = !!sent && "demo" in sent;
  const address = <span className="font-mono text-sm tabular [overflow-wrap:anywhere]">{email}</span>;
  const lead = !sent ? <>Sending a code to {address}.</> : demo ? <>No email goes to {address}.</> : "error" in sent ? <>No code reached {address} yet.</> : <>We sent a 6-digit code to {address}. Check spam too.</>;

  return (
    <AuthCard title="Check your email" lead={lead}>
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
                setNote("");
                setProblem(null);
              }}
              className="text-center font-mono text-2xl tracking-[0.4em] tabular"
            />
          )}
        </Field>
        <Button type="submit" variant="primary" block loading={busy || checking}>
          {busy ? "Signing in…" : "Verify"}
        </Button>
      </form>
      <p role="status" className="mt-3 min-h-5 text-sm text-ink-2">
        {note}
      </p>
      <div className="mt-1 flex flex-wrap justify-between gap-x-4 gap-y-1 text-[0.9375rem]">
        {demo ? null : (
          <button type="button" onClick={resend} className="inline-flex min-h-11 items-center font-semibold text-harbor">
            Send a new code
          </button>
        )}
        <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center font-semibold text-harbor">
          Use a different email
        </button>
      </div>

      {demo ? (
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
      ) : null}
    </AuthCard>
  );
}
