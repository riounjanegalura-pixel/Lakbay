import type { RefundStatus } from "@/lib/db/repo";
import { Chip, type Tone } from "@/components/ui/chip";
import type { IconName } from "@/components/ui/icon";

export const REFUND_STATUS: Record<RefundStatus, { label: string; tone: Tone; icon: IconName; detail: string }> = {
  requested: { label: "Waiting for the organizer", tone: "warn", icon: "clock", detail: "The organizer reads your reason and decides under the refund policy." },
  organizer_approved: { label: "Waiting for Lakbay", tone: "info", icon: "clock", detail: "The organizer's step is done. Lakbay checks it next." },
  approved: { label: "Approved, to be sent", tone: "info", icon: "refund", detail: "Both approvals are done. The money is sent next and recorded here with its reference number." },
  rejected: { label: "Refund declined", tone: "danger", icon: "x", detail: "The refund was declined. The reason is below. An admin can review disputes." },
  recorded: { label: "Refund sent", tone: "ok", icon: "check", detail: "The refund was recorded as sent." },
};

export function RefundChip({ status }: { status: RefundStatus }) {
  const m = REFUND_STATUS[status];
  return (
    <Chip tone={m.tone} icon={m.icon}>
      {m.label}
    </Chip>
  );
}
