import type { RefundStatus } from "@/lib/db/repo";
import { Chip, type Tone } from "@/components/ui/chip";
import type { IconName } from "@/components/ui/icon";

export const REFUND_STATUS: Record<RefundStatus, { label: string; tone: Tone; icon: IconName; detail: string }> = {
  requested: { label: "Owed back", tone: "info", icon: "refund", detail: "This money is owed back to you. It is sent to your GCash and recorded here with its reference number." },
  organizer_approved: { label: "Owed back", tone: "info", icon: "refund", detail: "This money is owed back to you. It is sent to your GCash and recorded here with its reference number." },
  approved: { label: "Owed back", tone: "info", icon: "refund", detail: "This money is owed back to you. Take it as Lakbay credit, or it is sent to your GCash and recorded here with its reference number." },
  credited: { label: "Taken as Lakbay credit", tone: "ok", icon: "check", detail: "You took this money as Lakbay credit. See it in your wallet." },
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
