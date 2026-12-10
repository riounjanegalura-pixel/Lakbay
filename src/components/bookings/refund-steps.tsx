import type { Refund } from "@/lib/db/repo";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/icon";

const STEPS = ["Requested", "Organizer approved", "Lakbay approved", "Money sent"];
/** Lakbay's own refund after a payment review: nobody asked and no organizer approved it. */
const ADMIN_STEPS = ["Decided by Lakbay after a payment review", "Money sent"];

export type RefundStepState = "done" | "current" | "rejected" | "todo";

/** How far a refund got: the number of steps done, and who stopped it if it was rejected. */
function progress(r: Refund): { done: number; rejectedBy: string | null } {
  if (r.origin === "admin") {
    if (r.status === "rejected") return { done: 1, rejectedBy: r.rejectedBy === "organizer" ? "the organizer" : "Lakbay" };
    return { done: r.status === "recorded" ? 2 : 1, rejectedBy: null };
  }
  if (r.status === "rejected") return r.rejectedBy === "admin" ? { done: 2, rejectedBy: "Lakbay" } : { done: 1, rejectedBy: "the organizer" };
  return { done: { requested: 1, organizer_approved: 2, approved: 3, recorded: 4 }[r.status], rejectedBy: null };
}

/** The steps of a refund in order, each done, current, rejected or still to come. */
export function refundStepsOf(r: Refund): { label: string; state: RefundStepState }[] {
  const { done, rejectedBy } = progress(r);
  return (r.origin === "admin" ? ADMIN_STEPS : STEPS).map((label, i) => {
    const state: RefundStepState = i < done ? "done" : i === done ? (rejectedBy ? "rejected" : "current") : "todo";
    return { label: state === "rejected" ? `Rejected by ${rejectedBy}` : label, state };
  });
}

/** The steps of a refund, each marked done, current, rejected or still to come. Words and icons, never colour alone. */
export function RefundSteps({ refund, className }: { refund: Refund; className?: string }) {
  const steps = refundStepsOf(refund);
  return (
    // Four across only where the card itself has room: in a narrow card the words broke apart.
    <div className={cx("@container", className)}>
    <ol className={cx("grid grid-cols-2 gap-1.5", steps.length === 4 && "@xl:grid-cols-4")} aria-label="Refund steps">
      {steps.map(({ label, state }) => {
        return (
          <li
            key={label}
            aria-current={state === "current" ? "step" : undefined}
            className={cx(
              "flex items-start gap-1.5 rounded-sm border px-2 py-1.5 text-sm",
              state === "done" && "border-harbor/25 bg-harbor-wash text-harbor-ink",
              state === "current" && "border-sun/40 bg-sun-wash font-semibold text-sun-ink",
              state === "rejected" && "border-danger/30 bg-danger-wash font-semibold text-danger",
              state === "todo" && "border-line text-ink-3",
            )}
          >
            <Icon name={state === "done" ? "check" : state === "rejected" ? "x" : state === "current" ? "clock" : "chevron-right"} size={14} className="mt-0.5 flex-none" />
            <span>
              {label}
              <span className="sr-only">, {state === "todo" ? "not yet" : state}</span>
            </span>
          </li>
        );
      })}
    </ol>
    </div>
  );
}
