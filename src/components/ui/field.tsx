"use client";

import { useId, type ComponentProps, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { cx } from "./cx";
import { Icon } from "./icon";

interface FieldIds {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

/** Label + control + hint + error, wired with ids. The control is a render prop. */
export function Field({
  label,
  hint,
  error,
  className,
  children,
  id: fixedId,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (ids: FieldIds) => ReactNode;
  /** A stable id when something else links to the control (a checklist, an error summary). */
  id?: string;
}) {
  const autoId = useId();
  const id = fixedId ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      {/* The id lets a composite control (a role="group" date field) name itself with aria-labelledby. */}
      <label className="field-label" htmlFor={id} id={`${id}-label`}>
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p id={errorId} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-danger">
          <Icon name="alert" size={16} className="mt-0.5" />
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="mt-1.5 text-sm text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type Force = { forceState?: "hover" | "focus" };

export function Input({ className, forceState, ...rest }: ComponentProps<"input"> & Force) {
  return <input className={cx("control", className)} data-force={forceState} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea className={cx("control min-h-28 resize-y", className)} {...rest} />;
}

export function Select({
  className,
  forceState,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & Force) {
  return (
    <select className={cx("control", className)} data-force={forceState} {...rest}>
      {children}
    </select>
  );
}

export function TextField({
  label,
  hint,
  error,
  className,
  ...input
}: { label: ReactNode; hint?: ReactNode; error?: ReactNode } & InputHTMLAttributes<HTMLInputElement> & Force) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(ids) => <Input {...ids} {...input} />}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...select
}: { label: ReactNode; hint?: ReactNode; error?: ReactNode } & SelectHTMLAttributes<HTMLSelectElement> & Force) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(ids) => (
        <Select {...ids} {...select}>
          {children}
        </Select>
      )}
    </Field>
  );
}
