import type { BookingStatus, PaymentStatus, ReceiptDecision, RefundStatus } from "@/lib/db/repo";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Icon, type IconName } from "./icon";

export type Tone = "neutral" | "info" | "ok" | "warn" | "danger" | "accent";

const toneClass: Record<Tone, string> = {
  neutral: "bg-paper-2 text-ink-2 border-line-2",
  info: "bg-harbor-wash text-harbor-ink border-harbor/25",
  ok: "bg-ok-wash text-ok border-ok/25",
  warn: "bg-warn-wash text-warn border-warn/30",
  danger: "bg-danger-wash text-danger border-danger/30",
  accent: "bg-sun-wash text-sun-ink border-sun/30",
};

/** A printed label. Never color alone: always a word, usually an icon. */
export function Chip({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: IconName;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex max-w-full items-center gap-1.5 rounded-sm border px-2 py-0.5 text-sm font-semibold leading-5",
        toneClass[tone],
        className,
      )}
    >
      {icon ? <Icon name={icon} size={15} style={{ width: "1.05em", height: "1.05em" }} /> : null}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

type Meta = { label: string; tone: Tone; icon: IconName };

export const BOOKING_STATUS: Record<BookingStatus, Meta> = {
  pending: { label: "Pending", tone: "warn", icon: "clock" },
  awaiting_payment: { label: "Awaiting payment", tone: "warn", icon: "wallet" },
  confirmed: { label: "Confirmed", tone: "ok", icon: "check" },
  completed: { label: "Completed", tone: "info", icon: "flag" },
  declined: { label: "Declined", tone: "danger", icon: "x" },
  expired: { label: "Expired", tone: "neutral", icon: "hourglass" },
  cancelled: { label: "Cancelled", tone: "neutral", icon: "ban" },
};

export const PAYMENT_STATUS: Record<PaymentStatus, Meta> = {
  unpaid: { label: "Unpaid", tone: "neutral", icon: "circle" },
  receipt_submitted: { label: "Receipt submitted", tone: "info", icon: "upload" },
  receipt_rejected: { label: "Receipt rejected", tone: "danger", icon: "alert" },
  partially_paid: { label: "Partially paid", tone: "info", icon: "half" },
  fully_paid: { label: "Fully paid", tone: "ok", icon: "check" },
  refund_requested: { label: "Refund requested", tone: "warn", icon: "refund" },
  refunded: { label: "Refunded", tone: "neutral", icon: "refund" },
};

/** Display-only: the stored payment status stays "refund_requested" until the refund is recorded. */
const REFUND_APPROVED_META: Meta = { label: "Refund approved, to be sent", tone: "info", icon: "refund" };

export const RECEIPT_STATUS: Record<ReceiptDecision, Meta> = {
  submitted: { label: "Being checked", tone: "info", icon: "clock" },
  verified: { label: "Verified", tone: "ok", icon: "check" },
  rejected: { label: "Rejected", tone: "danger", icon: "alert" },
};

type StatusChipProps =
  | { kind: "booking"; status: BookingStatus; className?: string }
  /** Pass `refund` (BookingView.openRefund) so an approved refund reads "Refund approved, to be sent". */
  | { kind: "payment"; status: PaymentStatus; refund?: RefundStatus | null; className?: string }
  | { kind: "receipt"; status: ReceiptDecision; className?: string };

export function StatusChip(props: StatusChipProps) {
  const meta =
    props.kind === "booking"
      ? BOOKING_STATUS[props.status]
      : props.kind === "payment"
        ? props.status === "refund_requested" && props.refund === "approved"
          ? REFUND_APPROVED_META
          : PAYMENT_STATUS[props.status]
        : RECEIPT_STATUS[props.status];
  return (
    <Chip tone={meta.tone} icon={meta.icon} className={props.className}>
      {meta.label}
    </Chip>
  );
}
