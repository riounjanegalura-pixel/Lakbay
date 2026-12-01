import type { RefundStatus } from "@/lib/db/repo";
import { Chip, type Tone } from "@/components/ui/chip";
import type { IconName } from "@/components/ui/icon";

export const REFUND_STATUS: Record<RefundStatus, { label: string; tone: Tone; icon: IconName; detail: string }> = {
  requested: { label: "Waiting for the organizer", tone: "warn", icon: "clock", detail: "The organizer reads your reason and decides under the refund policy." },
  approved: { label: "Approved, to be sent", tone: "info", icon: "refund", detail: "The organizer approved it and will send the money back, then record it here." },
  rejected: { label: "Refund declined", tone: "danger", icon: "x", detail: "The organizer declined the refund. Their reason is below. An admin can review disputes." },
  recorded: { label: "Refund sent", tone: "ok", icon: "check", detail: "The organizer recorded that the refund was sent." },
};

export function RefundChip({ status }: { status: RefundStatus }) {
  const m = REFUND_STATUS[status];
  return (
    <Chip tone={m.tone} icon={m.icon}>
      {m.label}
    </Chip>
  );
}
