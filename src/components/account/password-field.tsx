"use client";

import { useState, type ReactNode } from "react";
import { Field, Input } from "@/components/ui/field";
import { cx } from "@/components/ui/cx";

const LEVELS = ["Too short", "Weak", "Fair", "Good", "Strong"] as const;

/** 0 to 4. Words show it too, so colour is never the only cue. */
export function strength(pw: string): number {
  if (!pw) return 0;
  let n = 0;
  if (pw.length >= 8) n++;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) n++;
  if (pw.length >= 12) n++;
  if (/[^A-Za-z0-9]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) n++;
  return n;
}

export function PasswordField({
  label,
  value,
  onChange,
  error,
  hint,
  showMeter,
  autoComplete,
  id,
  name = "password",
  inputRef,
  enterKeyHint,
}: {
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  error?: ReactNode;
  hint?: ReactNode;
  showMeter?: boolean;
  autoComplete: "current-password" | "new-password";
  id?: string;
  name?: string;
  inputRef?: (el: HTMLInputElement | null) => void;
  enterKeyHint?: "go" | "done" | "next";
}) {
  const [shown, setShown] = useState(false);
  const level = strength(value);
  const longEnough = value.length >= 8;
  const mixed = /[A-Za-z]/.test(value) && /\d/.test(value);
  return (
    <div>
      <Field label={label} error={error} hint={showMeter ? undefined : hint} id={id}>
        {(ids) => (
          <div className="flex items-stretch gap-2">
            <Input
              {...ids}
              ref={inputRef}
              name={name}
              type={shown ? "text" : "password"}
              autoComplete={autoComplete}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint={enterKeyHint}
              required
              value={value}
              onChange={(e) => onChange(e.target.value)}
              className="min-w-0 flex-1"
            />
            <button
              type="button"
              onClick={() => setShown((s) => !s)}
              aria-label={shown ? "Hide password" : "Show password"}
              aria-pressed={shown}
              className="btn btn-secondary min-h-11 min-w-16 flex-none px-3"
            >
              {shown ? "Hide" : "Show"}
            </button>
          </div>
        )}
      </Field>
      {showMeter ? (
        <div className="mt-2">
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className={cx("h-1.5 flex-1 rounded-full", level >= i ? "bg-harbor" : "bg-line-2")} />
            ))}
          </div>
          <p className="mt-1.5 text-sm font-medium text-ink-2" aria-live="polite">
            Password strength: {LEVELS[level]}
          </p>
          <ul className="mt-1 space-y-0.5 text-sm text-ink-3">
            <li>{longEnough ? "Done: " : "Needed: "}8 or more characters</li>
            <li>{mixed ? "Done: " : "Needed: "}a letter and a number</li>
          </ul>
          {hint ? <p className="mt-1.5 text-sm text-ink-3">{hint}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
