import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentProps } from "react";
import { cx } from "./cx";

/** primary = the one orange next step per screen. danger = cancel/refund, outlined, never orange. */
export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";

interface Common {
  variant?: ButtonVariant;
  size?: "md" | "sm";
  block?: boolean;
  /** Styleguide only: render a state without interacting. */
  forceState?: "hover" | "focus";
}

function classes({ variant = "secondary", size = "md", block }: Common, className?: string) {
  return cx("btn", `btn-${variant}`, size === "sm" && "btn-sm", block && "btn-block", className);
}

export function Button({
  variant,
  size,
  block,
  loading,
  forceState,
  className,
  children,
  type = "button",
  disabled,
  ...rest
}: Common & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={classes({ variant, size, block }, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-force={forceState}
      {...rest}
    >
      {loading ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  block,
  forceState,
  className,
  ...rest
}: Common & ComponentProps<typeof Link> & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <Link className={classes({ variant, size, block }, className)} data-force={forceState} {...rest} />;
}
